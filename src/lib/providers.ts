import { parse } from 'csv-parse/sync';
import type { Player, Snapshot } from './types';
import { normalizeName } from './search';
export interface ValuationProvider { id: string; label: string; refresh(): Promise<{ players: Player[]; source: string; demo: boolean }> }
const teams = new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WAS FA'.split(' '));
const teamAliases: Record<string, string> = { JAC: 'JAX', KCC: 'KC', GBP: 'GB', NEP: 'NE', NOS: 'NO', SFO: 'SF', TBB: 'TB', WSH: 'WAS', OAK: 'LV', SD: 'LAC', STL: 'LAR' };
export function parseImport(text: string, format: 'csv' | 'json', source: string): Player[] {
  if (!source.trim()) throw new Error('Source attribution is required.');
  if (text.length > 5_000_000) throw new Error('Imports must be smaller than 5 MB.');
  let rows: unknown;
  try { rows = format === 'json' ? JSON.parse(text) : parse(text, { columns: true, skip_empty_lines: true, trim: true, bom: true }); } catch { throw new Error('Could not parse the file. Check the CSV headers or JSON syntax.'); }
  if (rows && !Array.isArray(rows) && typeof rows === 'object' && 'players' in rows) rows = (rows as { players: unknown }).players;
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000) throw new Error('Provide an array of 1–10,000 player records.');
  const ids = new Set<string>();
  return rows.map((raw, i) => {
    if (!raw || typeof raw !== 'object') throw new Error(`Row ${i + 1}: invalid player record.`);
    const r = raw as Record<string, unknown>;
    const id = String(r.id ?? '').trim(), name = String(r.name ?? '').trim();
    const position = String(r.position ?? '').toUpperCase();
    const rawTeam = String(r.team ?? 'FA').toUpperCase(); const team = teamAliases[rawTeam] ?? rawTeam;
    if (!id || id.length > 100 || !name || name.length > 100 || !['QB','RB','WR','TE'].includes(position) || !teams.has(team)) throw new Error(`Row ${i + 1}: valid id, name, position, and NFL team are required.`);
    if (ids.has(id)) throw new Error(`Row ${i + 1}: duplicate player ID ${id}.`); ids.add(id);
    const asOf = String(r.lastUpdated ?? '');
    if (!/^\d{4}-\d{2}-\d{2}/.test(asOf) || !Number.isFinite(Date.parse(asOf))) throw new Error(`Row ${i + 1}: provide a valid lastUpdated date.`);
    const p: Player = { id, name, position: position as Player['position'], team, valuationSource: source.trim().slice(0, 160), lastUpdated: new Date(asOf).toISOString(), active: r.active !== false && r.active !== 'false' };
    for (const key of ['redraftValue', 'dynastyValue', 'superflexValue'] as const) {
      if (r[key] === undefined || r[key] === '' || r[key] === null) continue;
      const value = Number(r[key]);
      if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) throw new Error(`Row ${i + 1}: ${key} must be between 0 and 1,000,000, exclusive of zero.`);
      p[key] = value;
    }
    if (!p.redraftValue && !p.dynastyValue && !p.superflexValue) throw new Error(`Row ${i + 1}: at least one format-specific value is required.`);
    if (r.age !== undefined && r.age !== '') { const age = Number(r.age); if (!Number.isFinite(age) || age < 18 || age > 60) throw new Error(`Row ${i + 1}: invalid age.`); p.age = age; }
    if (r.sleeperId) p.sleeperId = String(r.sleeperId);
    for (const key of ['positionalRank', 'overallRank'] as const) {
      if (r[key] === undefined || r[key] === '') continue;
      const rank = Number(r[key]); if (!Number.isInteger(rank) || rank < 1 || rank > 10000) throw new Error(`Row ${i + 1}: invalid ${key}.`); p[key] = rank;
    }
    if (r.injuryStatus) p.injuryStatus = String(r.injuryStatus).slice(0, 60);
    if (r.imageUrl) { let url: URL; try { url = new URL(String(r.imageUrl)); } catch { throw new Error(`Row ${i + 1}: invalid image URL.`); } if (url.protocol !== 'https:') throw new Error('Headshot URLs must use HTTPS.'); p.imageUrl = url.toString(); }
    return p;
  });
}
export class PermittedFeedProvider implements ValuationProvider {
  id = 'configured-feed'; label = 'Configured permitted valuation feed';
  async refresh() {
    const url = process.env.VALUATION_FEED_URL;
    if (!url) throw new Error('No permitted feed is configured. Import CSV/JSON, or set VALUATION_FEED_URL for a source you are licensed to use.');
    if (!url.startsWith('https://')) throw new Error('The valuation feed must use HTTPS.');
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw new Error(`The valuation provider returned HTTP ${response.status}. Your cached snapshot is unchanged.`);
    const text = await response.text(); const source = process.env.VALUATION_FEED_SOURCE ?? new URL(url).hostname;
    return { players: parseImport(text, response.headers.get('content-type')?.includes('csv') || new URL(url).pathname.endsWith('.csv') ? 'csv' : 'json', source), source, demo: false };
  }
}
export async function fetchSleeperMetadata(): Promise<Record<string, Record<string, unknown>>> {
  const response = await fetch('https://api.sleeper.app/v1/players/nfl', { signal: AbortSignal.timeout(20000), cache: 'no-store' });
  if (!response.ok) throw new Error(`Sleeper returned HTTP ${response.status}; cached metadata is still available.`);
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Sleeper returned an unexpected metadata response.');
  return data as Record<string, Record<string, unknown>>;
}
export function mergeSleeperMetadata(snapshot: Snapshot, metadata: Record<string, Record<string, unknown>>): Player[] {
  const values = Object.entries(metadata);
  return snapshot.players.map(p => {
    const matches = p.sleeperId ? values.filter(([id]) => id === p.sleeperId) : values.filter(([, v]) => normalizeName(String(v.full_name ?? `${v.first_name} ${v.last_name}`)) === normalizeName(p.name) && v.position === p.position);
    if (matches.length !== 1) return p;
    const [sleeperId, v] = matches[0]; const team = typeof v.team === 'string' ? (teamAliases[v.team] ?? v.team) : 'FA';
    // Keep valuation eligibility from the provider; metadata refreshes do not invent or alter values.
    return { ...p, sleeperId, team: teams.has(team) ? team : p.team, ...(typeof v.age === 'number' ? { age: v.age } : {}), injuryStatus: typeof v.injury_status === 'string' ? v.injury_status : undefined };
  });
}
