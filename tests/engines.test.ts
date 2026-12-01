import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPlayers } from '../src/lib/demo-data';
import { DEFAULT_SETTINGS, MODES, type Question, type Snapshot } from '../src/lib/types';
import { bestPackage, generateChallenge, validateChallenge } from '../src/lib/generator';
import { evaluate, packageValue, tradeAccuracy, validateAnswer } from '../src/lib/scoring';
import { nyDate, nextDaily, valueFor } from '../src/lib/game-config';
import { parseImport, mergeSleeperMetadata } from '../src/lib/providers';
import { searchPlayers } from '../src/lib/search';
const players = demoPlayers();
const snapshot: Snapshot = { id: 'test-snapshot', source: 'Test demonstration values', importedAt: '2026-12-01T00:00:00Z', asOf: '2025-08-01T00:00:00Z', demo: true, players };
test('trade accuracy follows the requested exponential curve', () => {
  for (const [submitted, expected] of [[1000,1000],[1050,819],[1100,670],[1200,449],[1500,135]]) assert.equal(tradeAccuracy(submitted, 1000), expected);
  assert.equal(tradeAccuracy(900,1000), tradeAccuracy(1100,1000));
  assert.throws(() => tradeAccuracy(50, 0)); assert.throws(() => tradeAccuracy(NaN,1000));
});
test('every format produces deterministic, achievable daily missions across a month', () => {
  for (const mode of MODES) for (let day = 1; day <= 31; day++) {
    const date = `2026-12-${String(day).padStart(2,'0')}`;
    const a = generateChallenge(date, mode, snapshot, DEFAULT_SETTINGS);
    assert.deepEqual(a, generateChallenge(date, mode, snapshot, DEFAULT_SETTINGS));
    assert.equal(new Set(a.questions.map(q => q.kind)).size, 7);
    assert.doesNotThrow(() => validateChallenge(a, players));
    assert.notEqual(a.id, generateChallenge(date, mode, { ...snapshot, id: 'new-snapshot' }, DEFAULT_SETTINGS).id);
    for (const q of a.questions.filter(q => q.kind === 'package')) { const solution = bestPackage(players, valueFor(players.find(p => p.id === q.targetIds[0])!, mode), mode, q.slots, DEFAULT_SETTINGS.packageFactor, q.targetIds); assert.ok(solution.error <= .12); }
  }
});
test('format values remain isolated; a QB has different superflex and redraft values', () => {
  const p = players.find(p => p.name === 'Josh Allen')!;
  assert.equal(valueFor(p,'redraft'),8000); assert.equal(valueFor(p,'dynasty'),7000); assert.equal(valueFor(p,'superflex'),10000);
  assert.equal(valueFor({ ...p, superflexValue: undefined }, 'superflex'),0);
});
test('supported package and clear-decision settings still produce valid daily missions', () => {
  for (const mode of MODES) for (const packageFactor of [.6, .9, 1]) for (const clearTradeThreshold of [.1, .25]) {
    const c = generateChallenge('2026-12-01', mode, snapshot, { ...DEFAULT_SETTINGS, packageFactor, clearTradeThreshold });
    assert.doesNotThrow(() => validateChallenge(c, players));
  }
});
test('duplicate players, target players, and missing slots are rejected', () => {
  const q = generateChallenge('2026-12-01','redraft',snapshot,DEFAULT_SETTINGS).questions.find(q => q.kind === 'package')!;
  assert.throws(() => validateAnswer(q,{ playerIds: Array(q.slots).fill(players[30].id) },players,'redraft'), /only appear once/);
  const ids = players.filter(p => p.id !== q.targetIds[0]).slice(0,q.slots - 1).map(p => p.id); ids.push(q.targetIds[0]);
  assert.throws(() => validateAnswer(q,{ playerIds: ids },players,'redraft'), /already on one side/);
  assert.throws(() => validateAnswer(q,{ playerIds: [] },players,'redraft'), /every player slot/);
});
test('ranking awards partial credit for ordered pairs; ties work in either direction', () => {
  const q: Question = { id:'rank', kind:'rank', title:'', subtitle:'', targetIds:[], givenIds:[], optionIds:players.slice(0,4).map(p => p.id), slots:4, difficulty:'In orbit' };
  const sorted = [...q.optionIds].sort((a,b) => valueFor(players.find(p=>p.id===b)!,'redraft') - valueFor(players.find(p=>p.id===a)!,'redraft'));
  assert.equal(evaluate(q,{playerIds:sorted},players,'redraft',DEFAULT_SETTINGS).score,1000);
  assert.equal(evaluate(q,{playerIds:[...sorted].reverse()},players,'redraft',DEFAULT_SETTINGS).score,0);
  [sorted[0],sorted[1]]=[sorted[1],sorted[0]];
  assert.equal(evaluate(q,{playerIds:sorted},players,'redraft',DEFAULT_SETTINGS).score,833);
});
test('auction respects the budget and timeout always scores zero', () => {
  const q: Question = { id:'auction',kind:'auction',title:'',subtitle:'',targetIds:[],givenIds:[],optionIds:[],slots:3,budget:10000,difficulty:'Deep space' };
  const ids=players.slice(0,3).map(p=>p.id);
  assert.equal(evaluate(q,{playerIds:ids},players,'redraft',DEFAULT_SETTINGS).score,0);
  q.budget=players.slice(0,3).reduce((s,p)=>s+valueFor(p,'redraft'),0);
  assert.equal(evaluate(q,{playerIds:ids},players,'redraft',DEFAULT_SETTINGS).score,1000);
  assert.equal(evaluate(q,{timeout:true},players,'redraft',DEFAULT_SETTINGS).score,0);
});
test('close subjective trades award partial credit and real consensus uses its locked sample', () => {
  const q: Question={id:'trade',kind:'decision',title:'',subtitle:'',targetIds:[players[0].id],givenIds:[players[1].id],optionIds:[],slots:0,difficulty:'Deep space'};
  assert.equal(evaluate(q,{choice:'decline'},players,'redraft',DEFAULT_SETTINGS).score,500);
  assert.match(evaluate(q,{choice:'accept'},players,'redraft',DEFAULT_SETTINGS).explanation,/roster/);
  q.kind='consensus'; q.consensus={side:'decline',votes:5,accept:1};
  assert.equal(evaluate(q,{choice:'decline'},players,'redraft',DEFAULT_SETTINGS).score,1000);
  assert.equal(evaluate(q,{choice:'accept'},players,'redraft',DEFAULT_SETTINGS).score,0);
});
test('CSV/JSON imports normalize metadata and reject malformed, duplicate, and unknown data', () => {
  const csv='id,name,position,team,redraftValue,lastUpdated\nplayer-1,"Smith, John",wr,JAC,3456,2026-11-30';
  const [p]=parseImport(csv,'csv','Licensed local source'); assert.equal(p.team,'JAX'); assert.equal(p.position,'WR'); assert.equal(p.name,'Smith, John'); assert.equal(p.dynastyValue,undefined);
  assert.equal(parseImport(JSON.stringify(players),'json','Demo').length,120);
  assert.throws(()=>parseImport(JSON.stringify([players[0],players[0]]),'json','x'),/duplicate/);
  assert.throws(()=>parseImport(JSON.stringify([{...players[0],redraftValue:-1}]),'json','x'),/redraftValue/);
  assert.throws(()=>parseImport(JSON.stringify([{...players[0],team:'NOTNFL'}]),'json','x'),/NFL team/);
  assert.throws(()=>parseImport(JSON.stringify([{...players[0],lastUpdated:'not-a-date'}]),'json','x'),/lastUpdated/);
  assert.throws(()=>parseImport(JSON.stringify([{...players[0],imageUrl:'javascript:alert(1)'}]),'json','x'),/HTTPS/);
  assert.throws(()=>parseImport('bad json','json','x'),/parse/);
  const fractional = parseImport(JSON.stringify([{...players[0], redraftValue:.25}]),'json','Chart values');
  assert.equal(fractional[0].redraftValue,.25);
  assert.equal(packageValue([fractional[0].id], fractional, 'redraft', .9),.25);
  assert.equal(tradeAccuracy(.25,packageValue([fractional[0].id], fractional, 'redraft', .9)),1000);
});
test('fuzzy search and team/position filters work without exposing values', () => {
  assert.ok(searchPlayers(players,'jeffersn').some(p=>p.name==='Justin Jefferson'));
  assert.equal(searchPlayers(players,'','QB','BUF').length,1);
  assert.equal(searchPlayers(players,'','QB','BUF',[players.find(p=>p.name==='Josh Allen')!.id]).length,0);
});
test('Sleeper metadata uses a stable ID and never changes valuation values', () => {
  const p=players[0]; const merged=mergeSleeperMetadata({...snapshot,players:[p]}, { '123':{full_name:p.name,position:p.position,team:'CIN',age:26} });
  assert.equal(merged[0].id,p.id); assert.equal(merged[0].sleeperId,'123'); assert.equal(merged[0].redraftValue,p.redraftValue);
});
test('New York daily boundaries handle both daylight saving transitions', () => {
  assert.equal(nyDate(new Date('2026-12-01T04:59:59Z')),'2026-11-30');
  assert.equal(nyDate(new Date('2026-12-01T05:00:00Z')),'2026-12-01');
  for (const iso of ['2026-03-08T05:00:00Z','2026-11-01T04:00:00Z']) {
    const now=new Date(iso), next=nextDaily(now); assert.notEqual(nyDate(new Date(next)),nyDate(now)); assert.equal(nyDate(new Date(next-2000)),nyDate(now));
  }
});
