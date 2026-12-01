import type { PublicPlayer } from './types';
export const normalizeName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = next; }
  return prev[b.length];
}
export function searchPlayers(players: PublicPlayer[], query: string, position = 'ALL', team = 'ALL', excluded: string[] = []) {
  const q = normalizeName(query);
  return players.filter(p => !excluded.includes(p.id) && (position === 'ALL' || p.position === position) && (team === 'ALL' || p.team === team))
    .map(p => ({ p, rank: !q ? 0 : normalizeName(p.name).includes(q) ? 0 : Math.min(...p.name.split(' ').map(n => editDistance(normalizeName(n), q))) + 1 }))
    .filter(r => r.rank === 0 || (q.length >= 3 && r.rank <= 3))
    .sort((a, b) => a.rank - b.rank || a.p.name.localeCompare(b.p.name)).map(r => r.p);
}
