import type { Mode, Player, QuestionKind } from './types';
export const MODE_NAMES: Record<Mode, string> = { redraft: 'Redraft PPR', dynasty: 'Dynasty 1QB', superflex: 'Dynasty Superflex' };
export const MODE_DETAILS: Record<Mode, string> = { redraft: 'Win this season.', dynasty: 'Build for the future.', superflex: 'Two QBs. A whole new orbit.' };
export const QUESTION_NAMES: Record<QuestionKind, string> = { match: 'Value match', package: 'Build a package', decision: 'Trade or decline', compare: 'Head to head', rank: 'Rank the players', missing: 'Missing piece', auction: 'Trade auction', consensus: 'Community consensus' };
export const MILESTONES = ['Earth', 'Upper Atmosphere', 'Low Earth Orbit', 'Moon', 'Mars', 'Asteroid Belt', 'Jupiter', 'Saturn', 'Neptune', 'Kuiper Belt', 'Interstellar Space', 'Nebula', 'Galactic Core', 'Deep Universe', 'Edge of the Universe'];
export const destination = (score: number) => MILESTONES[Math.min(14, Math.max(0, Math.floor(score / 500)))];
export const titleFor = (score: number) => ['Rookie GM', 'Waiver Wire Warrior', 'Trade Specialist', 'Franchise Builder', 'Elite GM', 'Galactic GM', 'Interstellar Commissioner'][Math.min(6, Math.floor(score / 1000))];
export const valueFor = (p: Player, mode: Mode): number => p[mode === 'redraft' ? 'redraftValue' : mode === 'dynasty' ? 'dynastyValue' : 'superflexValue'] ?? 0;
export function nyDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}-${parts.find(p => p.type === 'day')!.value}`;
}
export function nextDaily(now = new Date()): number {
  const today = nyDate(now);
  let lo = now.getTime(), hi = lo + 27 * 3600000;
  while (hi - lo > 1000) { const mid = Math.floor((hi + lo) / 2); if (nyDate(new Date(mid)) === today) lo = mid; else hi = mid; }
  return Math.ceil(hi / 1000) * 1000;
}
export const dailyNumber = (date: string) => Math.max(1, Math.floor((Date.parse(date + 'T12:00:00Z') - Date.parse('2026-01-01T12:00:00Z')) / 86400000) + 1);
export const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
export function shareText(session: import('./types').SessionView) {
  const score = session.answers.reduce((s, a) => s + a.evaluation.score, 0);
  return `🚀 TRADEORBIT ${session.challenge.practice ? 'PRACTICE' : '#' + String(dailyNumber(session.challenge.date)).padStart(3, '0')}\n${MODE_NAMES[session.challenge.mode]}\n\n${session.answers.map(a => a.evaluation.score >= 800 ? '🟩' : a.evaluation.score >= 400 ? '🟨' : '🟥').join('')}\n\nScore: ${fmt(score)} / 7,000\nDestination: ${destination(score)}\nStreak: ${session.streak} days\n${session.source.demo ? 'Demo valuations' : session.source.name}`;
}
