'use client';
import { useCallback, useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { PublicPlayer } from '@/lib/types';
import { fmt } from '@/lib/game-config';
import { searchPlayers } from '@/lib/search';
import { Modal } from './ui';
export function PlayerCard({ player, value, children }: { player: PublicPlayer; value?: number; children?: React.ReactNode }) {
  const [imageFailed, setImageFailed] = useState(false);
  return <div className="player-card"><div className={`player-avatar pos-${player.position}`}>{player.imageUrl && !imageFailed ? <img src={player.imageUrl} alt="" onError={() => setImageFailed(true)}/> : player.name.split(' ').map(n => n[0]).slice(0, 2).join('')}</div><div className="player-details"><strong>{player.name}</strong><small><span>{player.position}</span><span>·</span><span>{player.team}</span>{player.injuryStatus && <span className="injury-status">{player.injuryStatus}</span>}</small></div>{value !== undefined && <span className="player-value">{fmt(value)}</span>}{children}</div>;
}
export function PlayerSearch({ players, excluded, onSelect, onClose }: { players: PublicPlayer[]; excluded: string[]; onSelect: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState(''), [position, setPosition] = useState('ALL'), [team, setTeam] = useState('ALL');
  const teams = useMemo(() => [...new Set(players.map(p => p.team))].sort(), [players]);
  const matches = useMemo(() => searchPlayers(players, query, position, team, excluded), [players, query, position, team, excluded]);
  return <Modal title="Find your next great trade." onClose={onClose}><div className="search-modal"><div className="search-field"><Search size={18}/><input aria-label="Search players" placeholder="Search any eligible player…" value={query} onChange={e => setQuery(e.target.value)}/>{query && <button className="icon-button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15}/></button>}</div><div className="search-filters">{['ALL','QB','RB','WR','TE'].map(p => <button key={p} onClick={() => setPosition(p)} className={`position-filter ${position === p ? 'active' : ''}`} aria-pressed={position === p}>{p === 'ALL' ? 'All' : p}</button>)}<label className="select-wrap"><span className="sr-only">Filter by team</span><select aria-label="Filter by team" value={team} onChange={e => setTeam(e.target.value)}><option value="ALL">All teams</option>{teams.map(t => <option key={t}>{t}</option>)}</select></label></div><div className="search-results">{matches.length ? matches.map(p => <button key={p.id} className="search-result" onClick={() => onSelect(p.id)}><PlayerCard player={p}><Plus size={16} className="muted"/></PlayerCard></button>) : <div className="no-results">No players in this orbit.<br/>Try a different name, position, or team.</div>}</div><div className="search-count">{matches.length} eligible players · Values are revealed after submission</div></div></Modal>;
}
export function PlayerSlots({ count, selected, onChange, players, excluded, label = 'YOUR PACKAGE' }: { count: number; selected: string[]; onChange: (ids: string[]) => void; players: PublicPlayer[]; excluded: string[]; label?: string }) {
  const [slot, setSlot] = useState<number | null>(null); const close = useCallback(() => setSlot(null), []);
  return <div><div className="slot-label"><span>{label}</span><span>{selected.filter(Boolean).length} / {count}</span></div><div className="selected-players">{Array.from({ length: count }, (_, i) => {
    const player = players.find(p => p.id === selected[i]);
    return player ? <PlayerCard key={i} player={player}><button className="icon-button remove-player" onClick={() => { const copy = [...selected]; copy[i] = ''; onChange(copy); }} aria-label={`Remove ${player.name}`}><X size={15}/></button></PlayerCard> : <button key={i} className="empty-slot" onClick={() => setSlot(i)} aria-label={`Search player for slot ${i + 1}`}><Search size={17}/><span>{count > 1 ? `Add player ${i + 1}` : 'Search for a player'}</span><small>QB, RB, WR, TE</small><Plus size={16}/></button>;
  })}</div>{slot !== null && <PlayerSearch players={players} excluded={[...excluded, ...selected.filter(Boolean)]} onSelect={id => { const next = Array.from({ length: count }, (_, i) => selected[i] ?? ''); next[slot] = id; onChange(next); close(); }} onClose={close}/>}</div>;
}
