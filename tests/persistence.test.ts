import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
process.env.TRADEORBIT_DB = ':memory:';
const { getDb, getSnapshot, saveSnapshot, writeSetting } = await import('../src/lib/database');
const { dailyChallenge, startSession, getSession, submitAnswer, advanceSession, statistics, leaderboard, loadChallenge } = await import('../src/lib/service');
const { DEFAULT_SETTINGS } = await import('../src/lib/types');
const { nyDate } = await import('../src/lib/game-config');
const user=randomUUID();
test('daily progress and locked snapshots persist; restart and duplicate submissions cannot change official scores', () => {
  const first=startSession(user,'redraft',false);
  assert.equal(first.challenge.questions.length,7);
  assert.ok(first.players.every(p=>!('redraftValue' in p) && !('dynastyValue' in p) && !('superflexValue' in p)));
  const restart=startSession(user,'redraft',false); assert.equal(restart.id,first.id); assert.equal(restart.deadline,first.deadline);
  assert.equal(getSession(first.id,user).id,first.id);
  const snapshot=getSnapshot(); const edited=snapshot.players.map(p=>({...p,redraftValue:(p.redraftValue??1)+123}));
  saveSnapshot(edited,'New test source',false); writeSetting('scoring',{...DEFAULT_SETTINGS,errorDecay:6});
  const locked=dailyChallenge('redraft'); assert.equal(locked.snapshotId,first.challenge.snapshotId); assert.equal(locked.settings.errorDecay,4);
  const other=startSession(randomUUID(),'redraft',false); assert.equal(other.challenge.id,first.challenge.id);
  const q=first.challenge.questions[0]; const chosen=first.players.find(p=>!q.targetIds.includes(p.id))!;
  const answered=submitAnswer(first.id,user,0,{playerIds:[chosen.id]});
  const duplicate=submitAnswer(first.id,user,0,{timeout:true}); assert.deepEqual(duplicate.answers,answered.answers);
  const advanced=advanceSession(first.id,user,0); assert.equal(advanced.index,1);
  const doubleAdvance=advanceSession(first.id,user,0); assert.equal(doubleAdvance.index,1); assert.equal(doubleAdvance.deadline,advanced.deadline);
  for(let index=1;index<7;index++){ submitAnswer(first.id,user,index,{timeout:true}); advanceSession(first.id,user,index); }
  assert.equal(getSession(first.id,user).status,'complete'); assert.equal(startSession(user,'redraft',false).status,'complete');
  assert.equal(statistics(user,'redraft').games,1); assert.equal(statistics(user,'redraft').streak,1);
  assert.equal(leaderboard(user,'redraft','daily').filter(e=>e.isYou).length,1);
  assert.equal((getDb().prepare('SELECT COUNT(*) AS n FROM leaderboard_entries WHERE user_id=?').get(user) as {n:number}).n,1);
});
test('server deadlines expire on reload and cannot be extended by the client', () => {
  const s=startSession(user,'dynasty',true);
  getDb().prepare('UPDATE game_sessions SET deadline=? WHERE id=?').run(Date.now()-1000,s.id);
  const recovered=getSession(s.id,user); assert.equal(recovered.status,'reveal'); assert.equal(recovered.answers[0].evaluation.timedOut,true); assert.equal(recovered.answers[0].evaluation.score,0);
  assert.throws(()=>getSession(s.id,randomUUID()),/unavailable/);
});
test('practice is unlimited and does not affect daily statistics or leaderboards', () => {
  const before=statistics(user,'redraft').games;
  const a=startSession(user,'redraft',true), b=startSession(user,'redraft',true); assert.notEqual(a.id,b.id); assert.notEqual(a.challenge.id,b.challenge.id);
  for(let index=0;index<7;index++){submitAnswer(a.id,user,index,{timeout:true});advanceSession(a.id,user,index);}
  assert.equal(statistics(user,'redraft').games,before); assert.ok(statistics(user,'redraft').history.some(h=>h.practice));
});
test('expired submissions are scored as unanswered even when an answer is supplied', () => {
  const s=startSession(user,'superflex',true); getDb().prepare('UPDATE game_sessions SET deadline=? WHERE id=?').run(0,s.id);
  const result=submitAnswer(s.id,user,0,{playerIds:[s.players.find(p=>!s.challenge.questions[0].targetIds.includes(p.id))!.id]});
  assert.equal(result.answers[0].evaluation.timedOut,true); assert.equal(result.answers[0].evaluation.score,0);
});
