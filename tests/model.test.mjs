import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compare, illustration, parseFile} from '../web/model.mjs';
import {limits,examples} from '../web/config.mjs';

const opts = {confirmed:true, measured:true, wattsA:80, wattsB:150};
const render = examples.find(x => x.id === 'render');
const left = illustration(render,'a'), right = illustration(render,'b');
const header = 'workload,settings,seconds\n';
const v1 = changes => JSON.stringify({results:[{
  command:'build demo',times:[11,9],exit_codes:[0,0],mean:100,...changes
}]});
const v2 = (changes, version='2.0.0') => JSON.stringify({
  schema_version:2, metadata:{hyperfine_version:version}, results:[{
    command:'build demo',
    measurements:[8,12].map(value => ({exit_code:0,time_wall_clock:{value,unit:'second'}})),
    parameters:{threads:{value:'8'}}, ...changes
  }]
});

test('illustrations have stable distinct keys, positive inputs and ordered ranges', () => {
  assert.equal(new Set(examples.map(row => row.id)).size, examples.length);
  for (const item of [...examples, {...render,id:'another',job:'Extra'}]) {
    assert.match(item.id,/^[a-z0-9-]+$/);
    for (const side of ['a','b']) {
      assert.ok(item[side].watts > 0);
      const row = illustration(item,side);
      assert.ok(row.seconds >= row.low && row.seconds <= row.high);
      assert.equal(row.job,item.job);
    }
  }
});

test('shorter job, higher throughput, worse efficiency, precise break-even point', () => {
  const result = compare(left,right,opts);
  assert.equal(result.ratio,1.5);
  assert.equal(result.overlap,false);
  assert.deepEqual(result.energy.joules,[960,1200]);
  assert.deepEqual(result.energy.efficiency,[3.75,3]);
  assert.equal(result.energy.efficiencyRatio,0.8);
  assert.equal(result.energy.breakEven,120);
  assert.equal(compare(left,right,{...opts,wattsB:120}).energy.efficiencyRatio,1);
  assert.equal(compare(left,right,{...opts,wattsB:100}).energy.efficiencyRatio,1.2);
});

test('matching and confirmed conditions are mandatory even for timing ratios', () => {
  for (const row of [{...right,job:'Other input'},{...right,format:'CSV'},
    illustration(examples.find(x => x.id === 'threads'),'b'),null]) {
    const result = compare(left,row,opts);
    assert.ok(result.reason);
    assert.equal(result.ratio,undefined);
    assert.equal(result.energy,undefined);
  }
  assert.ok(compare(left,right,{...opts,confirmed:false}).reason);
  assert.equal(compare(left,left,opts).overlap,true);
});

test('ratings or incomplete measurements cannot produce efficiency', () => {
  for (const options of [{measured:false}, ...[0,-1,undefined,null,Infinity,NaN,'80'].flatMap(
    value => [{wattsA:value},{wattsB:value}])]) {
    const result = compare(left,right,{...opts,...options});
    assert.equal(result.ratio,1.5);
    assert.equal(result.energy,undefined);
  }
  assert.equal(compare(left,right,{...opts,wattsA:1e308}).powerError,true);
});

test('supplied template, CRLF, quoted commas, escaped quotes and repeat groups', () => {
  const template = readFileSync(new URL('../web/template.csv',import.meta.url),'utf8');
  const [frame] = parseFile('\uFEFF'+template.replaceAll('\n','\r\n'));
  assert.equal(frame.seconds,12);
  assert.equal(frame.settings,'1080p, 8 threads');
  const rows = parseFile(header+'"demo ""one""",x,1e-3\nnext,y,3\n"demo ""one""",x,.003');
  assert.equal(rows.length,2);
  assert.equal(rows[0].seconds,.002);
  assert.equal(rows[0].job,'demo "one"');
  assert.equal(rows[1].job,'next');
});

test('malformed CSV, empty groups and excessive result counts fail closed', () => {
  for (const line of ['', 'x,,2','x,z,','x,z,12s','x,z,0','x,z,0xfe','x,z,-4','x,z,1,2',
    'x,z,2,','x,z,1e400','"x,z,2','x,z,1\ninvalid','x,z,1\nx,z,NaN']) {
    assert.throws(() => parseFile(header+line),Error,line);
  }
  assert.throws(() => parseFile('workload,settings,milliseconds\nx,y,1'));
  assert.throws(() => parseFile(header+Array.from({length:limits.rows+1},(_,i) => i+',x,1').join('\n')));
  assert.throws(() => parseFile(header+'x,y,1\n'.repeat(limits.runs+1)));
});

test('v1 derives times from repetitions and compares unordered parameter maps', () => {
  const [a] = parseFile(v1({parameters:{x:'foo',y:'bar'}}));
  const [b] = parseFile(v1({parameters:{y:'bar',x:'foo'}}));
  assert.equal(a.seconds,10);
  assert.equal(compare(a,b,opts).ratio,1);
  assert.ok(compare(a,parseFile(v1({parameters:{x:'other'}}))[0],opts).reason);
});

test('v2 requires elapsed seconds, version, parameter and environment compatibility', () => {
  const [a] = parseFile(v2({environment:{NUM_THREADS:'8',HOST:'private-string'}}));
  const [b] = parseFile(v2({environment:{HOST:'private-string',NUM_THREADS:'8'}}));
  assert.equal(a.seconds,10);
  assert.equal(compare(a,b,opts).ratio,1);
  assert.ok(!JSON.stringify(a).includes('private-string'));
  assert.ok(compare(a,parseFile(v2({environment:{NUM_THREADS:'4'}}))[0],opts).reason);
  const [plain] = parseFile(v2());
  const [alt] = parseFile(v2({parameters:{threads:{value:'7'}}}));
  assert.match(compare(plain,alt,opts).reason,/settings/);
  assert.ok(compare(plain,parseFile(v2({},'2.1.0'))[0],opts).reason);
  assert.ok(compare(plain,parseFile(v1())[0],opts).reason);
});

test('unsupported JSON and failed or partial jobs never enter an average', () => {
  for (const text of ['{}','null','{oops','{"schema_version":3}',v1({exit_codes:[0]}),
    v1({times:[0,1]}),v1({times:[8,'9']}),v1({exit_codes:[1,0]}),v1({exit_codes:[null,0]}),
    v1({command:''}), v2({measurements:[]}),v2({measurements:[{exit_code:0}]}),
    v2({measurements:[{time_wall_clock:{unit:'ms',value:200},exit_code:0}]}),
    v2({measurements:[{time_wall_clock:{unit:'second',value:2},exit_code:1}]})]) {
    assert.throws(() => parseFile(text));
  }
});

import {projectBatch} from '../web/model.mjs';
test('sequential jobs scale the mean time and only confirmed energy', () => {
  const machines = [{seconds:12},{seconds:8}];
  assert.deepEqual(projectBatch(30,machines,[960,1200]),[{seconds:360,wh:8},{seconds:240,wh:10}]);
  assert.equal(projectBatch(30,machines)[1].wh,null);
  for (const n of [0,1.2,1000001,NaN]) assert.equal(projectBatch(n,machines),null);
});
