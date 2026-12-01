import type { Challenge, Mode, Player, Question, Settings, Snapshot } from './types';
import { valueFor } from './game-config';
import { packageValue } from './scoring';
export function seededRandom(seed: string) {
  let state = 2166136261;
  for (const c of seed) { state ^= c.charCodeAt(0); state = Math.imul(state, 16777619); }
  return () => { state += 0x6D2B79F5; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy;
}
export function bestPackage(players: Player[], target: number, mode: Mode, count: number, factor: number, excluded: string[] = []) {
  const pool = players.filter(p => !excluded.includes(p.id) && p.active !== false && valueFor(p, mode) > 0).sort((a, b) => valueFor(a, mode) - valueFor(b, mode));
  let best: string[] = [], error = Infinity;
  const consider = (ps: Player[]) => { const e = Math.abs(ps.reduce((s, p) => s + valueFor(p, mode), 0) * (count > 1 ? factor : 1) - target); if (e < error) { error = e; best = ps.map(p => p.id); } };
  if (count === 1) pool.forEach(p => consider([p]));
  else if (count === 2) for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) consider([pool[i], pool[j]]);
  else for (let i = 0; i < pool.length - 2; i++) { let j = i + 1, k = pool.length - 1; while (j < k) { consider([pool[i], pool[j], pool[k]]); const sum = (valueFor(pool[i], mode) + valueFor(pool[j], mode) + valueFor(pool[k], mode)) * factor; if (sum < target) j++; else k--; } }
  return { ids: best, error: error / target };
}
export function generateChallenge(date: string, mode: Mode, snapshot: Snapshot, settings: Settings, practiceSeed?: string): Challenge {
  const seed = `${date}:${mode}:${snapshot.id}:${practiceSeed ?? 'daily'}`;
  const rng = seededRandom(seed);
  const all = snapshot.players.filter(p => p.active !== false && valueFor(p, mode) > 0);
  if (all.length < 24) throw new Error('At least 24 eligible, valued players are needed in this format. Import a larger dataset.');
  const ordered = [...all].sort((a, b) => valueFor(b, mode) - valueFor(a, mode));
  const pool = shuffle(all, rng); const used = new Set<string>();
  const questions: Question[] = [];
  const add = (q: Omit<Question, 'id'>) => { const question = { ...q, id: `${seed}:q${questions.length}` }; questions.push(question); [...q.targetIds, ...q.givenIds, ...q.optionIds].forEach(id => used.add(id)); };
  const blank = { targetIds: [] as string[], givenIds: [] as string[], optionIds: [] as string[], slots: 1 };
  const target = pool.find(p => bestPackage(all, valueFor(p, mode), mode, 1, 1, [p.id]).error <= 0.12);
  if (!target) throw new Error('No achievable value match exists in this snapshot.');
  add({ ...blank, kind: 'match', title: 'Find their fantasy equal.', subtitle: 'Choose a player with the closest trade value.', targetIds: [target.id], difficulty: 'Warm-up' });
  const tradeTarget = shuffle(ordered.slice(0, Math.max(8, Math.floor(all.length / 3))), rng).find(p => !used.has(p.id))!;
  const favorReceive = rng() > 0.5;
  const separation = settings.clearTradeThreshold + 0.12;
  const desired = valueFor(tradeTarget, mode) * (favorReceive ? 1 - separation : 1 / (1 - separation));
  let pair = bestPackage(all, desired, mode, 2, settings.packageFactor, [...used, tradeTarget.id]);
  const received = valueFor(tradeTarget, mode);
  const offered = packageValue(pair.ids, all, mode, settings.packageFactor);
  if (Math.abs(received - offered) / Math.max(received, offered) < settings.clearTradeThreshold) {
    pair = bestPackage(all, received * (favorReceive ? 1 / (1 - separation) : 1 - separation), mode, 2, settings.packageFactor, [...used, tradeTarget.id]);
  }
  add({ ...blank, kind: 'decision', title: 'Make the call.', subtitle: 'Would you accept this offer? Use the calculator’s view of value.', targetIds: [tradeTarget.id], givenIds: pair.ids, slots: 0, difficulty: 'Warm-up' });
  const a = pool.find(p => !used.has(p.id))!;
  const b = pool.find(p => !used.has(p.id) && p.id !== a.id && Math.abs(valueFor(p, mode) - valueFor(a, mode)) / Math.max(valueFor(p, mode), valueFor(a, mode)) >= settings.clearTradeThreshold)!;
  if (!b) throw new Error('The values in this dataset are too similar for a comparison question.');
  add({ ...blank, kind: 'compare', title: 'Who carries more value?', subtitle: 'Pick the more valuable player in your selected format.', optionIds: shuffle([a.id, b.id], rng), difficulty: 'Warm-up' });
  let packageSlots = rng() > 0.55 ? 3 : 2;
  const eliteCandidates = shuffle(ordered.slice(0, Math.max(10, Math.floor(all.length / 3))), rng);
  let elite = eliteCandidates.find(p => !used.has(p.id) && bestPackage(all, valueFor(p, mode), mode, packageSlots, settings.packageFactor, [p.id]).error <= 0.12);
  if (!elite && packageSlots === 3) { packageSlots = 2; elite = eliteCandidates.find(p => !used.has(p.id) && bestPackage(all, valueFor(p, mode), mode, 2, settings.packageFactor, [p.id]).error <= 0.12); }
  if (!elite) throw new Error('This dataset needs more balanced package values.');
  add({ ...blank, kind: 'package', title: 'Build a blockbuster.', subtitle: `Match this player with a ${packageSlots}-player package. A ${Math.round((1 - settings.packageFactor) * 100)}% package discount applies.`, targetIds: [elite.id], slots: packageSlots, difficulty: 'In orbit' });
  add({ ...blank, kind: 'rank', title: 'Put your rankings on the line.', subtitle: 'Arrange these players from most valuable to least valuable.', optionIds: pool.filter(p => !used.has(p.id)).slice(0, 4).map(p => p.id), slots: 4, difficulty: 'In orbit' });
  const missingTarget = shuffle(ordered.slice(0, Math.max(14, Math.floor(all.length / 2))), rng).find(p => !used.has(p.id) && bestPackage(all, valueFor(p, mode), mode, 2, settings.packageFactor, [p.id]).error <= 0.1);
  if (!missingTarget) throw new Error('No achievable missing-piece trade exists in this snapshot.');
  const missingPair = bestPackage(all, valueFor(missingTarget, mode), mode, 2, settings.packageFactor, [missingTarget.id]);
  add({ ...blank, kind: 'missing', title: 'Find the missing piece.', subtitle: 'Add one player to balance the trade. The package discount applies.', targetIds: [missingTarget.id], givenIds: [missingPair.ids[Math.floor(rng() * 2)]], difficulty: 'Deep space' });
  const budgetPlayers = shuffle(ordered.slice(Math.floor(all.length / 3)), rng).slice(0, 3);
  const unroundedBudget = budgetPlayers.reduce((s, p) => s + valueFor(p, mode), 0) * 1.04;
  const budgetStep = 10 ** (Math.floor(Math.log10(unroundedBudget)) - 2);
  const budget = Number((Math.ceil(unroundedBudget / budgetStep) * budgetStep).toPrecision(12));
  add({ ...blank, kind: 'auction', title: 'Make every point count.', subtitle: 'Build the most valuable three-player package within your budget. Individual values stay hidden until you commit.', slots: 3, budget, difficulty: 'Deep space' });
  const challenge = { id: seed, date, mode, snapshotId: snapshot.id, questions, settings: { ...settings }, practice: !!practiceSeed };
  validateChallenge(challenge, snapshot.players);
  return challenge;
}
export function validateChallenge(challenge: Challenge, players: Player[]) {
  if (challenge.questions.length !== 7) throw new Error('A flight must contain seven questions.');
  for (const q of challenge.questions) {
    const ids = [...q.targetIds, ...q.givenIds, ...q.optionIds];
    if (new Set(ids).size !== ids.length) throw new Error('A generated trade contains duplicate players.');
    if (ids.some(id => !players.some(p => p.id === id && p.active !== false && valueFor(p, challenge.mode) > 0))) throw new Error('A generated question contains a missing player value.');
    if (q.kind === 'decision') {
      const receive = packageValue(q.targetIds, players, challenge.mode, challenge.settings.packageFactor), give = packageValue(q.givenIds, players, challenge.mode, challenge.settings.packageFactor);
      if (Math.abs(receive - give) / Math.max(receive, give) < challenge.settings.clearTradeThreshold) throw new Error('A binary trade question is too close to score definitively.');
    }
    if (q.kind === 'rank' && q.optionIds.length < 3) throw new Error('Not enough players for a ranking.');
    if (q.kind === 'match' || q.kind === 'package') {
      const target = packageValue(q.targetIds, players, challenge.mode, challenge.settings.packageFactor);
      if (bestPackage(players, target, challenge.mode, q.slots, challenge.settings.packageFactor, q.targetIds).error > 0.15) throw new Error('The generated trade has no close answer.');
    }
    if (q.kind === 'missing') {
      const target = packageValue(q.targetIds, players, challenge.mode, 1);
      const viable = players.some(p => ![...q.targetIds, ...q.givenIds].includes(p.id) && p.active !== false && valueFor(p, challenge.mode) > 0 && Math.abs(packageValue([...q.givenIds, p.id], players, challenge.mode, challenge.settings.packageFactor) - target) / target <= 0.15);
      if (!viable) throw new Error('The missing-piece trade has no close answer.');
    }
    if (q.kind === 'auction') {
      const min = players.filter(p => p.active !== false && valueFor(p, challenge.mode) > 0).sort((a, b) => valueFor(a, challenge.mode) - valueFor(b, challenge.mode)).slice(0, q.slots).reduce((s, p) => s + valueFor(p, challenge.mode), 0);
      if (!q.budget || min > q.budget) throw new Error('The auction budget cannot fit an eligible package.');
    }
  }
}
