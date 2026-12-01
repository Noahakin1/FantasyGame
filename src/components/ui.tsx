'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, AudioLines, BarChart3, Check, ChevronDown, Flame, Info, Orbit, Trophy, Volume2, VolumeX, X, Zap, Accessibility } from 'lucide-react';
import { MODES, type Mode } from '@/lib/types';
import { MODE_NAMES, nextDaily } from '@/lib/game-config';
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  const data = await response.json(); if (!response.ok) throw new Error(data.error ?? 'Could not reach mission control. Try again.'); return data;
}
export function usePreferences() {
  const [reduced, setReduced] = useState(false), [muted, setMuted] = useState(true), [ready, setReady] = useState(false);
  useEffect(() => { try { setReduced(localStorage.getItem('to-reduced') === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : localStorage.getItem('to-reduced') === 'true'); setMuted(localStorage.getItem('to-muted') !== 'false'); } catch {} setReady(true); }, []);
  useEffect(() => { if (ready) { try { localStorage.setItem('to-reduced', String(reduced)); localStorage.setItem('to-muted', String(muted)); } catch {} document.documentElement.dataset.reduced = String(reduced); } }, [ready, reduced, muted]);
  return { reduced, muted, toggleReduced: () => setReduced(x => !x), toggleMuted: () => setMuted(x => !x) };
}
export function useMode() {
  const [mode, update] = useState<Mode>('redraft');
  useEffect(() => { try { const m = localStorage.getItem('to-mode'); if (MODES.includes(m as Mode)) update(m as Mode); } catch {} }, []);
  const setMode = (m: Mode) => { update(m); try { localStorage.setItem('to-mode', m); } catch {} };
  return [mode, setMode] as const;
}
export function useCountdown(deadline?: number, offset = 0) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => { const tick = () => setRemaining(Math.max(0, Math.ceil(((deadline ?? nextDaily()) - Date.now() - offset) / 1000))); tick(); const interval = setInterval(tick, 250); return () => clearInterval(interval); }, [deadline, offset]);
  return remaining;
}
export function clockText(seconds: number) { return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
export function Header({ onHelp, streak, compact = false }: { onHelp?: () => void; streak?: number; compact?: boolean }) {
  const path = usePathname();
  return <header className={`site-header ${compact ? 'header-compact' : ''}`}>
    <Link href="/" className="brand" aria-label="TradeOrbit home"><span className="brand-mark"><Orbit size={25} strokeWidth={1.5}/></span><span>TRADE<span className="brand-light">ORBIT</span><span className="brand-dot">.</span></span></Link>
    {!compact && <nav aria-label="Main navigation"><Link className={path === '/' ? 'active' : ''} href="/">Flight deck</Link><Link className={path === '/stats' ? 'active' : ''} href="/stats">Mission log</Link><Link className={path === '/leaderboard' ? 'active' : ''} href="/leaderboard">Leaderboard</Link></nav>}
    <div className="header-right">{streak !== undefined && <span className="streak-pill"><Flame size={15}/><b>{streak}</b><span>day streak</span></span>}{onHelp && <button className="icon-button help-button" onClick={onHelp} aria-label="How to play"><Info size={19}/></button>}{!compact && <Link className="mobile-stats icon-button" href="/stats" aria-label="Mission log"><BarChart3 size={20}/></Link>}{!compact && <Link className="mobile-stats icon-button mobile-leaderboard" href="/leaderboard" aria-label="Leaderboard"><Trophy size={19}/></Link>}</div>
  </header>;
}
export function ModeSelector({ value, onChange, compact = false }: { value: Mode; onChange: (mode: Mode) => void; compact?: boolean }) {
  if (compact) return <label className="select-wrap"><span className="sr-only">Fantasy format</span><select aria-label="Fantasy format" value={value} onChange={e => onChange(e.target.value as Mode)}>{MODES.map(m => <option key={m} value={m}>{MODE_NAMES[m]}</option>)}</select><ChevronDown size={14}/></label>;
  return <div className="mode-selector" role="group" aria-label="Fantasy format">{MODES.map(m => <button key={m} aria-pressed={value === m} onClick={() => onChange(m)} className={value === m ? 'selected' : ''}>{MODE_NAMES[m]}{value === m && <span className="mode-dot"/>}</button>)}</div>;
}
export function Footer({ preferences, source = 'Demo valuations', onSource }: { preferences: ReturnType<typeof usePreferences>; source?: string; onSource?: () => void }) {
  return <footer className="site-footer"><div className="footer-caption"><span className="status-dot"/>ALL SYSTEMS GO<span className="footer-separator">/</span><button onClick={onSource} className="text-button">{source}<ArrowUpRight size={12}/></button></div><span className="footer-note">A little football knowledge. An entire universe.</span><div className="footer-controls"><button className={`icon-button ${preferences.reduced ? 'enabled' : ''}`} onClick={preferences.toggleReduced} aria-label={preferences.reduced ? 'Enable full motion' : 'Reduce motion'} title="Reduced motion" aria-pressed={preferences.reduced}><Accessibility size={17}/></button><button className="icon-button" onClick={preferences.toggleMuted} aria-label={preferences.muted ? 'Enable sound' : 'Mute sound'} title={preferences.muted ? 'Enable sound' : 'Mute sound'}>{preferences.muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button></div></footer>;
}
export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement; ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') { const items = ref.current?.querySelectorAll<HTMLElement>('button,a,input,select,textarea,[tabindex="0"]'); if (!items?.length) return; const first = items[0], last = items[items.length - 1]; if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } };
    document.addEventListener('keydown', key); const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; previous?.focus(); };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20}/></button></div>{children}</motion.div></div>;
}
export function HowToPlay({ onClose }: { onClose: () => void }) {
  return <Modal title="Your next great trade is out there." onClose={onClose}><p className="muted">Seven decisions. One daily mission. See how far your fantasy football instincts can take you.</p><div className="instruction-list"><div><span><Orbit size={21}/></span><section><h3>Choose your universe</h3><p>Redraft PPR, Dynasty 1QB, or Dynasty Superflex. Each format has its own valuations and daily challenge.</p></section></div><div><span><Zap size={21}/></span><section><h3>Trust your football instincts</h3><p>You have 30 seconds per question. Match values, build trades, compare players, rank them, and make the most of your auction budget. Values appear after you submit.</p></section></div><div><span><Trophy size={21}/></span><section><h3>Trade well. Travel farther.</h3><p>Earn up to 1,000 points per answer and 7,000 per flight. Accuracy drives distance; there’s no speed bonus. Ranking earns partial credit.</p></section></div></div><div className="info-note"><Info size={17}/><p>One official flight per format, per day, per local profile. Your timer keeps running if you leave. Practice as much as you like. New missions arrive at midnight in New York.</p></div><button className="primary-button full" onClick={onClose}>Ready for liftoff <Check size={18}/></button></Modal>;
}
export function SourceInfo({ onClose }: { onClose: () => void }) {
  return <Modal title="The values behind the voyage" onClose={onClose}><div className="demo-label">TRANSPARENT BY DESIGN</div><p>The bundled roster contains 120 players with hand-authored demonstration values and historical team metadata dated August 1, 2025. These are not live market prices.</p><p className="muted">Each flight locks a valuation snapshot for its format. Later imports and settings changes never alter an existing daily challenge.</p><p className="muted">Import a permitted CSV or JSON source in local development tools. Sleeper can refresh player metadata, but does not supply trade valuations. Player portraits appear only when a permitted image URL is provided.</p><div className="info-note"><Info size={17}/><p>Calculator preferences describe relative value. Actual fantasy decisions depend on your roster, league, and goals. Community percentages only appear after at least five real local votes.</p></div>{process.env.NODE_ENV === 'development' && <Link href="/admin" className="secondary-button full" onClick={onClose}>Open mission control <ArrowUpRight size={17}/></Link>}</Modal>;
}
export function Loading({ text = 'Contacting mission control…' }: { text?: string }) { return <div className="loading-state"><Orbit className="spin-slow" size={32}/><p>{text}</p></div>; }
export function ErrorNotice({ error, onRetry }: { error: string; onRetry?: () => void }) { return <div className="error-notice" role="alert"><Info size={18}/><span>{error}</span>{onRetry && <button onClick={onRetry}>Retry</button>}</div>; }
export function playSound(score: number, muted: boolean) {
  if (muted) return;
  try { const context = new AudioContext(); [0, 1, 2].forEach(i => { const oscillator = context.createOscillator(), gain = context.createGain(); oscillator.connect(gain); gain.connect(context.destination); oscillator.type = 'sine'; oscillator.frequency.value = (score >= 800 ? 440 : 261.6) * [1, 1.25, 1.5][i]; gain.gain.setValueAtTime(0, context.currentTime + i * .1); gain.gain.linearRampToValueAtTime(.07, context.currentTime + i * .1 + .03); gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + .8); oscillator.start(context.currentTime + i * .1); oscillator.stop(context.currentTime + .9); }); setTimeout(() => void context.close(), 1100); } catch {}
}
