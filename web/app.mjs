import {illustration, parseFile, compare, positive, projectBatch} from './model.mjs';
import {examples, limits} from './config.mjs';

const $ = id => document.getElementById(id);
const standard = new Intl.NumberFormat('en-CA',{maximumSignificantDigits:5});
const scientific = new Intl.NumberFormat('en-CA',{maximumSignificantDigits:5,notation:'scientific'});
const number = n => (n >= 1e8 || (n > 0 && n < 0.001) ? scientific : standard).format(n);
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const names = ['a','b'];
const imports = {a:[],b:[]};
const requests = {a:0,b:0};
let example, report;

function change(ratio, unit, tie) {
  const delta = (ratio - 1) * 100;
  if (Math.abs(delta) < 1e-10) return tie;
  const magnitude = Math.abs(delta);
  const percent = magnitude < 0.01 ? 'under 0.01' :
    magnitude > 99.99 && delta < 0 ? 'over 99.99' :
    magnitude.toLocaleString('en-CA', {maximumFractionDigits:2});
  return percent + '% ' + (delta > 0 ? 'more ' : 'fewer ') + unit;
}

function bars(id,values) {
  const group = $(id);
  group.replaceChildren();
  values.forEach((value,index) => {
    const row = document.createElement('div');
    row.className = 'bar ' + names[index];
    const amount = node('b',number(value));
    const track = document.createElement('span');
    const fill = document.createElement('i');
    fill.style.width = (value / Math.max(...values) * 100) + '%';
    track.append(fill);
    row.append(node('b',names[index].toUpperCase()), track, amount);
    group.append(row);
  });
}

function renderRaw(side,row,joules,watts) {
  const entry = document.createElement('article');
  entry.className = side;
  entry.append(node('h4','Machine ' + side.toUpperCase()));
  if (row) {
    entry.append(node('strong',row.job),node('p',row.settings));
    if (row.overrides) entry.append(node('p','Environment overrides checked locally · ' + row.overrides));
    const math = [number(row.seconds) + ' s'];
    if (joules) math.push(' × ' + number(watts) + ' W = ' + number(joules) + ' J');
    entry.append(node('b',math.join('')));
    const details = document.createElement('details');
    const count = row.times.length;
    const range = count > 1 ? ' · ' + number(row.low) + '–' + number(row.high) + ' s' : '';
    details.append(node('summary',count + (count === 1 ? ' run' : ' runs') + range),
      node('p',row.format + ' · Seconds per run'),
      node('p',row.times.map(number).join(', ')));
    entry.append(details);
  } else {
    entry.append(node('p','Waiting for a file.'));
  }
  $('raw').append(entry);
}

function selected(side) {
  return example ? illustration(example,side) : imports[side][$('job-'+side).selectedIndex];
}

function render() {
  const a = selected('a'), b = selected('b');
  const options = {
    confirmed: Boolean(example || $('matched').checked),
    measured: Boolean(example || $('measured').checked),
    wattsA: example ? example.a.watts : $('watts-a').valueAsNumber,
    wattsB: example ? $('power').valueAsNumber : $('watts-b').valueAsNumber
  };
  const comparison = compare(a,b,options);
  const {reason,ratio,overlap,energy,powerError} = comparison;
  const sameJob = a && b && a.job === b.job;
  $('result-title').textContent = sameJob ? a.job : 'Comparison';
  $('mode').textContent = example ? 'Fictional example' : 'Local files';
  $('results').classList.toggle('blocked', Boolean(reason));
  $('charts').hidden = Boolean(reason);
  $('energy').hidden = !energy;
  $('missing').hidden = Boolean(reason || energy);
  $('tune').hidden = !(energy && example);
  $('download').hidden = Boolean(reason);
  $('summary').textContent = reason || 'Compared with A, B delivers ' +
    change(ratio,'jobs per hour','the same throughput') +
    (energy ? ' and ' + change(energy.efficiencyRatio,'jobs per watt-hour','the same efficiency') : '') +
    '.';
  $('speed').replaceChildren();
  $('perWh').replaceChildren();
  $('precision').textContent = '';
  $('explain').textContent = '';
  $('missing').textContent = '';
  $('threshold').textContent = '';
  $('raw').replaceChildren();
  renderRaw('a',a,energy?.joules[0],options.wattsA);
  renderRaw('b',b,energy?.joules[1],options.wattsB);
  report = undefined;
  $('batch').hidden = Boolean(reason);
  $('totals').replaceChildren();
  if (reason) return;

  bars('speed',[a.rate,b.rate]);
  if (energy) {
    bars('perWh',energy.efficiency);
    const threshold = 'B matches A’s energy per job at ' + number(energy.breakEven) + ' W if its time stays fixed.';
    if (example) {
      $('draw').textContent = number(options.wattsB) + ' W';
      $('threshold').textContent = threshold;
    } else {
      $('explain').textContent = threshold;
    }
  } else {
    $('missing').textContent = powerError ? 'Power calculation is outside the supported range.' :
      'For efficiency, provide two positive power readings and confirm both were measured at the wall.';
  }
  const caveat = a.times.length < 2 || b.times.length < 2 ? 'Repeat both jobs to check for variation.' :
    overlap ? 'Run times overlap. Repeat the test before relying on a difference.' :
    'Observed times can vary between runs.';
  $('precision').textContent = 'Each figure uses the mean elapsed time. ' + caveat;
  report = {
    example:example?.id || null,
    powerSource:!energy ? null : example ? 'Simulated' : 'User-confirmed mean wall watts over timed runs',
    source:example ? 'Fictional illustration' : 'Local files with user-confirmed matching settings',
    units:{times:'s',seconds:'mean s',rate:'jobs/h',low:'s',high:'s',watts:'average wall W',
      joules:'J/job',efficiency:'jobs/Wh',breakEven:'W for B at equal energy per job'},
    a,b,comparison,
    watts:energy ? [options.wattsA,options.wattsB] : null
  };
  drawBatch();
}

const duration = seconds => seconds < 60 ? number(seconds) + ' s' :
  seconds < 3600 ? number(seconds / 60) + ' min' : number(seconds / 3600) + ' h';
function drawBatch() {
  if (!report) return;
  const out = $('totals'), input = $('jobs');
  const batch = projectBatch(input.valueAsNumber, [report.a, report.b], report.comparison.energy?.joules);
  out.replaceChildren();
  input.setAttribute('aria-invalid',String(!batch));
  if (!batch) {
    out.textContent = input.validity.valid && input.value ? 'Total outside the supported range.' : 'Enter a whole number from 1 to 1,000,000.';
    return;
  }
  batch.forEach(({seconds, wh}, i) => {
    const row = node('div','');
    row.append(node('b', i ? 'B' : 'A'), node('span',duration(seconds)));
    if (wh != null) row.append(node('span',number(wh)+' Wh'));
    out.append(row);
  });
}
$('jobs').addEventListener('input',drawBatch);

function clearChecks() {
  $('matched').checked = false;
  $('measured').checked = false;
}

function clearSide(side) {
  requests[side]++;
  imports[side] = [];
  $('job-'+side).replaceChildren();
  $('job-'+side).disabled = true;
  $('status-'+side).textContent = '';
  $('watts-'+side).value = '';
  $('watts-'+side).removeAttribute('aria-invalid');
  $('watts-'+side).disabled = true;
  clearChecks();
}

function choose(item, write=true) {
  example = item;
  names.forEach(side => {
    clearSide(side);
    $('file-'+side).value = '';
  });
  $('uploads').hidden = Boolean(example);
  $('own').setAttribute('aria-pressed',String(!example));
  examples.forEach(x => $('example-'+x.id).setAttribute('aria-pressed', String(x === example)));
  if (example) {
    $('power').max = Math.max(240, example.b.watts * 1.5);
    $('power').value = example.b.watts;
  }
  if (write) {
    const url = location.pathname + (example ? '#example='+example.id : '');
    history.replaceState(null,'',url);
  }
  render();
}

async function load(side) {
  const file = $('file-'+side).files[0];
  clearSide(side);
  render();
  if (!file) return;
  const current = requests[side];
  const status = $('status-'+side);
  const select = $('job-'+side);
  status.textContent = 'Reading locally…';
  try {
    if (file.size > limits.bytes) throw new Error('File too large. Try a smaller export.');
    const text = await file.text();
    if (current !== requests[side]) return;
    const rows = parseFile(text);
    imports[side] = rows;
    rows.forEach((row,i) => {
      const label = (i+1) + '. ' + row.job + ' · ' + row.settings;
      select.add(new Option(label, String(i)));
    });
    select.disabled = false;
    $('watts-'+side).disabled = false;
    status.textContent = rows[0].format + ' · ' + rows.length + (rows.length === 1 ? ' result' : ' results');
  } catch (error) {
    if (current !== requests[side]) return;
    clearSide(side);
    status.textContent = 'Unable to load. ' + (error instanceof DOMException ? 'Check file access.' : error.message);
    $('file-'+side).value = '';
  }
  clearChecks();
  render();
}

names.forEach(side => {
  $('file-'+side).addEventListener('change',() => load(side));
  $('job-'+side).addEventListener('change',() => {
    clearChecks();
    $('watts-'+side).value = '';
    $('watts-'+side).removeAttribute('aria-invalid');
    render();
  });
  $('watts-'+side).addEventListener('input',() => {
    const input = $('watts-'+side);
    const invalid = input.validity.badInput || (input.value && !positive(input.valueAsNumber));
    input.setAttribute('aria-invalid',String(Boolean(invalid)));
    render();
  });
});
examples.forEach(item => {
  const button = node('button',item.label);
  button.id = 'example-' + item.id;
  button.type = 'button';
  button.addEventListener('click',() => choose(item));
  $('examples').append(button);
});
$('own').onclick = () => {
  if (example) choose(null);
  $('file-title').focus();
};
$('clear').onclick = () => {
  choose(null);
  $('file-a').focus();
};
$('power').oninput = render;
$('restore').onclick = () => {
  $('power').value = example.b.watts;
  render();
};
$('matched').onchange = render;
$('measured').onchange = render;
$('download').onclick = () => {
  if (!report) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
  link.download = 'hardware-bench.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),10000);
};
$('limit').textContent = limits.bytes / (1024 ** 2) + ' MiB';
$('limits').textContent = 'Up to ' + number(limits.rows) + ' results and ' + number(limits.runs) +
  ' runs per file. Use identical, case-sensitive job and settings labels on both sides.';
function fromLink() {
  const id = new URLSearchParams(location.hash.slice(1)).get('example');
  return examples.find(item => item.id === id);
}
choose(fromLink() || examples[0],false);
window.addEventListener('hashchange',() => {
  const item = fromLink();
  if (item) choose(item,false);
});
