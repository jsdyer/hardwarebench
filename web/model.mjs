import {limits} from './config.mjs';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function label(value) {
  check(typeof value === 'string' && value.trim() && value.length <= limits.label &&
    !/[\u0000\r\n\u202a-\u202e\u2066-\u2069]/u.test(value),
    'Provide short, non-empty, single-line names for each workload and setting.');
  return value;
}

export function positive(value) {
  return Number.isFinite(value) && value > 0;
}

function sample(times) {
  check(Array.isArray(times) && times.length && times.every(positive),
    'Each result needs at least one successful run with a positive elapsed time in seconds.');
  const seconds = times.reduce((x, y) => x + y, 0) / times.length;
  check(positive(seconds) && positive(3600 / seconds), 'Timing is outside the supported range.');
  return {times, seconds, rate:3600 / seconds, low:Math.min(...times), high:Math.max(...times)};
}

// Keep environment values out of the visible page and downloaded reports.
const environments = new WeakMap();

function settingsMap(input, wrapped = false) {
  const obj = input === undefined ? {} : input;
  check(obj && typeof obj === 'object' && !Array.isArray(obj), 'Unsupported Hyperfine settings.');
  return Object.keys(obj).sort().map(k => [label(k), label(wrapped ? obj[k]?.value : obj[k])]);
}

function parseJson(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('Invalid JSON. Use the complete Hyperfine JSON export.'); }
  const v2 = data.schema_version === 2;
  check(v2 || data.schema_version === undefined, 'Unsupported Hyperfine schema. Use v1 or v2 JSON.');
  check(Array.isArray(data.results) && data.results.length && data.results.length <= limits.rows,
    'Expected a Hyperfine results array with 1 to ' + limits.rows + ' results.');
  const version = v2 ? label(data.metadata?.hyperfine_version) : 'v1';
  return data.results.map(row => {
    check(row && typeof row === 'object', 'Invalid Hyperfine result.');
    const job = label(row.command);
    const params = settingsMap(row.parameters, v2);
    const env = settingsMap(row.environment);
    const settings = params.length ? JSON.stringify(params) : 'No parameters';
    let times;
    if (v2) {
      check(Array.isArray(row.measurements), 'Missing Hyperfine v2 measurements.');
      times = row.measurements.map(m => {
        check(m?.exit_code === 0, 'A command failed or has no exit code. Export a clean run.');
        check(m.time_wall_clock?.unit === 'second', 'Expected wall-clock measurements in seconds.');
        return m.time_wall_clock.value;
      });
    } else {
      times = row.times;
      check(Array.isArray(row.exit_codes) && row.exit_codes.length === times?.length &&
        row.exit_codes.every(code => code === 0), 'Check all runs have a matching zero exit code.');
    }
    const result = {job, settings, format:'Hyperfine ' + version, times, overrides:env.length};
    environments.set(result,JSON.stringify(env));
    return result;
  });
}

// One record per line. Quoted fields can contain commas and pairs of double quotes.
function fields(line) {
  const tokens = [];
  let rest = line;
  for (let n=0; n<3; n++) {
    const token = /^(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/.exec(rest);
    check(token && Boolean(token[3]) === (n < 2), 'Expected exactly three CSV fields per line. Check the quoting.');
    tokens.push(token[1] !== undefined ? token[1].replaceAll('""','"') : token[2]);
    rest = rest.slice(token[0].length);
  }
  return tokens;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/);
  check(lines.shift() === 'workload,settings,seconds' && lines.length,
    'Expected Hyperfine JSON or a CSV with workload,settings,seconds and at least one run.');
  check(lines.length <= limits.runs, 'Too many CSV rows.');
  const rows = new Map();
  for (const line of lines) {
    const [job,settings,value] = fields(line);
    const key = JSON.stringify([label(job),label(settings)]);
    if (!rows.has(key)) rows.set(key, {job,settings,format:'CSV',times:[]});
    check(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()), 'Use decimal seconds in the third column.');
    rows.get(key).times.push(Number(value));
  }
  return [...rows.values()];
}

export function parseFile(text) {
  check(!text.includes('\ufffd'), 'Save your file as UTF-8.');
  const body = text.trim();
  const rows = body.startsWith('{') ? parseJson(body) : parseCsv(body);
  check(rows.length <= limits.rows && rows.reduce((n,row) => n + row.times.length,0) <= limits.runs,
    'Limit each file to ' + limits.rows + ' results and ' + limits.runs + ' runs.');
  return rows.map(row => Object.assign(row, sample(row.times)));
}

export function illustration(example, side) {
  const row = example[side];
  return {job:example.job, format:'Illustration', settings:row.settings, ...sample(row.times)};
}

export function compare(a,b,{confirmed, measured, wattsA, wattsB} = {}) {
  if (!a || !b) return {reason:'Choose one result from each file.'};
  if (a.format !== b.format) return {reason:'Different export types or Hyperfine versions. Use the same format and version.'};
  if (a.job !== b.job) return {reason:'Different workloads. Select the same command or job in both files.'};
  if (environments.get(a) !== environments.get(b))
    return {reason:'Different environment overrides. Check the variables supplied to Hyperfine.'};
  if (a.settings !== b.settings) return {reason:'Different settings. Match the thread count, parameters and test profile.'};
  if (!confirmed) return {reason:'Check the settings and confirm the runs are comparable.'};
  const ratio = a.seconds / b.seconds;
  if (!positive(ratio) || !positive(ratio * 100)) return {reason:'Timing ratio is outside the supported range.'};
  const result = {ratio, overlap:a.high >= b.low && a.low <= b.high};
  if (!measured || !positive(wattsA) || !positive(wattsB)) return result;
  const joules = [a.seconds * wattsA,b.seconds * wattsB];
  const efficiency = joules.map(j => 3600 / j);
  const efficiencyRatio = joules[0] / joules[1];
  const breakEven = joules[0] / b.seconds;
  if (![...joules,...efficiency,efficiencyRatio,efficiencyRatio * 100,breakEven].every(positive))
    return {...result, powerError:true};
  return {...result, energy:{joules,efficiency,efficiencyRatio,breakEven}};
}

// Sequential execution only. Preserve the existing power confirmation boundary.
export function projectBatch(count, machines, joules) {
  if (!Number.isInteger(count) || count < 1 || count > 1e6) return null;
  const rows = machines.map((m,i) => ({
    seconds: count * m.seconds,
    wh: joules ? joules[i] / 3600 * count : null
  }));
  return rows.every(r => positive(r.seconds) && (!joules || positive(r.wh))) ? rows : null;
}
