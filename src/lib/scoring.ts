import type { AnswerInput, Evaluation, Mode, Player, Question, Settings } from './types';
import { valueFor } from './game-config';
export function tradeAccuracy(submitted: number, target: number, decay = 4) {
  if (target <= 0 || !Number.isFinite(target) || !Number.isFinite(submitted) || submitted < 0) throw new Error('Invalid trade values.');
  return Math.round(Math.max(0, 1000 * Math.exp(-decay * Math.abs(submitted - target) / target)));
}
export function packageValue(ids: string[], players: Player[], mode: Mode, factor: number) {
  return ids.reduce((sum, id) => { const p = players.find(p => p.id === id); if (!p || valueFor(p, mode) <= 0) throw new Error('A player has no valuation in this format.'); return sum + valueFor(p, mode); }, 0) * (ids.length > 1 ? factor : 1);
}
export function validateAnswer(q: Question, input: AnswerInput, players: Player[], mode: Mode) {
  if (input.timeout) return;
  if (q.kind === 'decision' || q.kind === 'consensus') { if (!['accept', 'decline'].includes(input.choice ?? '')) throw new Error('Choose accept or decline.'); return; }
  const ids = input.playerIds;
  if (!Array.isArray(ids) || ids.length !== (q.kind === 'rank' ? q.optionIds.length : q.slots)) throw new Error('Fill every player slot before submitting.');
  if (new Set(ids).size !== ids.length) throw new Error('A player can only appear once in a trade.');
  if (ids.some(id => typeof id !== 'string' || !players.some(p => p.id === id && p.active !== false && valueFor(p, mode) > 0))) throw new Error('Choose an eligible player with a value in this format.');
  if (q.kind === 'rank' || q.kind === 'compare') { if (ids.some(id => !q.optionIds.includes(id))) throw new Error('Choose from the players in this question.'); }
  else if (ids.some(id => [...q.targetIds, ...q.givenIds].includes(id))) throw new Error('That player is already on one side of this trade.');
}
export function evaluate(q: Question, input: AnswerInput, players: Player[], mode: Mode, settings: Settings): Evaluation {
  validateAnswer(q, input, players, mode);
  const ids = input.playerIds ?? [];
  const val = (id: string) => valueFor(players.find(p => p.id === id)!, mode);
  const target = q.budget ?? (q.kind === 'compare' ? Math.max(...q.optionIds.map(val)) : packageValue(q.targetIds, players, mode, settings.packageFactor));
  const values = [...new Set([...q.targetIds, ...q.givenIds, ...q.optionIds, ...ids])].map(id => ({ id, value: val(id) }));
  const base: Evaluation = { score: 0, distance: 0, error: null, correct: false, timedOut: !!input.timeout, targetValue: target, submittedValue: 0, values, message: 'Time to recalibrate', explanation: '' };
  if (input.timeout) return { ...base, message: 'Time’s up. Keep exploring.', explanation: 'No answer was recorded within 30 seconds. Your next question is a fresh start.' };
  if (q.kind === 'rank') {
    let pairs = 0, ordered = 0;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { pairs++; if (val(ids[i]) >= val(ids[j])) ordered++; }
    base.score = Math.round(1000 * ordered / pairs);
    base.correctOrder = [...q.optionIds].sort((a, b) => val(b) - val(a));
    base.explanation = `${ordered} of ${pairs} player pairs in the right order. Equal values count as correctly ordered in either direction.`;
  } else if (q.kind === 'decision' || q.kind === 'consensus') {
    const given = packageValue(q.givenIds, players, mode, settings.packageFactor);
    base.submittedValue = given;
    const relative = (target - given) / Math.max(target, given);
    const preferred = q.kind === 'consensus' && q.consensus ? q.consensus.side : relative >= 0 ? 'accept' : 'decline';
    base.preferred = preferred;
    base.score = input.choice === preferred ? 1000 : q.consensus ? 0 : Math.abs(relative) < settings.clearTradeThreshold ? 500 : 0;
    base.explanation = q.consensus ? `The locked sample of ${q.consensus.votes} real votes preferred ${preferred}. This is community opinion, not an objective trade verdict.` : `The calculator favors ${preferred === 'accept' ? 'receiving' : 'keeping'} by ${(Math.abs(relative) * 100).toFixed(1)}%. ${Math.abs(relative) < settings.clearTradeThreshold ? 'This is close; either choice earns credit. ' : ''}Your roster and preferences can change the decision.`;
  } else {
    const submitted = q.kind === 'compare' ? val(ids[0]) : q.kind === 'auction' ? ids.reduce((s, id) => s + val(id), 0) : packageValue([...q.givenIds, ...ids], players, mode, settings.packageFactor);
    base.submittedValue = submitted;
    if (q.kind === 'compare') { base.score = submitted === target ? 1000 : 0; base.preferred = q.optionIds.find(id => val(id) === target); base.explanation = `The higher-valued player leads by ${(Math.abs(val(q.optionIds[0]) - val(q.optionIds[1])) / target * 100).toFixed(1)}% in this ${mode === 'redraft' ? 'redraft PPR' : mode === 'dynasty' ? 'dynasty 1QB' : 'superflex'} snapshot.`; }
    else {
      base.error = Math.abs(submitted - target) / target;
      base.score = q.kind === 'auction' ? submitted > target ? 0 : Math.round(1000 * submitted / target) : tradeAccuracy(submitted, target, settings.errorDecay);
      base.explanation = q.kind === 'auction' ? submitted > target ? `You went ${submitted - target} points over budget. Auctions score only packages within the budget.` : `You used ${(submitted / target * 100).toFixed(1)}% of your budget. Individual values are added without a package adjustment in auctions.` : `Your ${ids.length + q.givenIds.length > 1 ? 'adjusted package' : 'player'} was ${(base.error * 100).toFixed(1)}% ${submitted > target ? 'above' : 'below'} the target value.${ids.length + q.givenIds.length > 1 ? ` A ${Math.round((1 - settings.packageFactor) * 100)}% package discount accounts for consolidating talent.` : ''}`;
    }
  }
  base.correct = base.score === 1000;
  base.distance = Math.round(base.score * settings.distanceMultiplier);
  base.message = base.score === 1000 ? 'Perfect. Engage warp drive.' : base.score >= 800 ? 'Excellent trade, commander.' : base.score >= 500 ? 'A solid course correction.' : base.score > 0 ? 'A little room to explore.' : 'Every GM has a learning orbit.';
  return base;
}
