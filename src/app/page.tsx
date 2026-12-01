'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Clock3, Crosshair, HelpCircle, Radio, Rocket, Sparkles } from 'lucide-react';
import { Space } from '@/components/space';
import { api, clockText, ErrorNotice, Footer, Header, HowToPlay, ModeSelector, SourceInfo, useCountdown, useMode, usePreferences } from '@/components/ui';
import { dailyNumber } from '@/lib/game-config';
import type { SessionView } from '@/lib/types';
interface HomeData { date: string; nextDaily: number; serverNow: number; streak: number; best: number; daily: { id: string; status: string; completed_at: string | null } | null; source: { name: string; asOf: string; demo: boolean; count: number } }
export default function HomePage() {
  const preferences = usePreferences(), [mode, setMode] = useMode(), router = useRouter();
  const [data, setData] = useState<HomeData | null>(null), [error, setError] = useState(''), [launching, setLaunching] = useState<'daily' | 'practice' | null>(null), [modal, setModal] = useState<'help' | 'source' | null>(null);
  const [offset, setOffset] = useState(0), [dayVersion, setDayVersion] = useState(0); const countdown = useCountdown(data?.nextDaily, offset);
  const closeModal = useCallback(() => setModal(null), []);
  useEffect(() => { let cancelled = false; setData(null); setError(''); api<HomeData>('home?mode=' + mode).then(d => { if (!cancelled) { setData(d); setOffset(d.serverNow - Date.now()); } }).catch(e => { if (!cancelled) setError(e.message); }); return () => { cancelled = true; }; }, [mode, dayVersion]);
  useEffect(() => { if (data && countdown === 0 && Date.now() + offset >= data.nextDaily) setDayVersion(v => v + 1); }, [countdown, data, offset]);
  async function launch(practice: boolean) { setLaunching(practice ? 'practice' : 'daily'); setError(''); try { const session = await api<SessionView>('session', { mode, practice }); try { localStorage.setItem('to-session', session.id); } catch {} router.push('/play/' + session.id); } catch (e) { setError((e as Error).message); setLaunching(null); } }
  return <div className="app-shell landing"><Space reduced={preferences.reduced}/><Header streak={data?.streak ?? 0} onHelp={() => setModal('help')}/>
    <main className="landing-main"><motion.section className="hero-copy" initial={{ opacity: 0, y: preferences.reduced ? 0 : 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }}>
      <div className="eyebrow"><span className="status-dot"/> FANTASY FOOTBALL. A NEW FRONTIER.</div>
      <h1>Great trades.<br/><span>Greater distances.</span></h1>
      <p className="hero-description">How far can your fantasy football<br className="desktop-break"/> knowledge take you?</p>
      <p className="hero-support">Seven questions. One daily mission. An entire universe to explore.</p>
      <div className="launch-console"><div className="console-heading"><span><Radio size={14}/> DAILY MISSION <b>#{data ? String(dailyNumber(data.date)).padStart(3, '0') : '…'}</b></span><span className="next-launch"><Clock3 size={12}/> {clockText(countdown)}</span></div>
        <ModeSelector value={mode} onChange={setMode}/>
        <button className="primary-button launch-button" disabled={!!launching || !data} onClick={() => launch(false)}><Rocket size={19}/><span>{launching === 'daily' ? 'Preparing for liftoff…' : data?.daily?.completed_at ? 'View Today’s Flight' : data?.daily ? 'Resume Daily Challenge' : 'Launch Daily Challenge'}</span><ArrowRight size={19}/></button>
        <div className="launch-secondary"><button className="practice-button" disabled={!!launching || !data} onClick={() => launch(true)}>{launching === 'practice' ? 'Setting a course…' : 'Practice Mode'}<ArrowRight size={15}/></button><span>Unlimited flights. Sharpen your instincts.</span></div>
      </div>
      {error && <ErrorNotice error={error}/>}
      <button className="how-link" onClick={() => setModal('help')}><HelpCircle size={15}/> First time in the captain’s seat? <span>How to play <ArrowRight size={13}/></span></button>
    </motion.section><div className="mission-annotation"><span className="tiny-cross">+</span><div>VESSEL 001<span>THE TRADE EXPLORER</span></div><span className="annotation-line"/></div>
    <div className="launch-coordinates"><Crosshair size={13}/><span>28.5729° N &nbsp; 80.6490° W</span><span className="coordinate-caption">READY WHEN YOU ARE</span></div>
    </main>
    <div className="mission-facts"><div><span className="fact-number">07</span><section><h3>Decisions that matter</h3><p>Trades, rankings, and gut calls.</p></section></div><div><span className="fact-number">30<span>s</span></span><section><h3>Trust your instincts</h3><p>Knowledge wins. Speed doesn’t.</p></section></div><div><Sparkles className="fact-sparkle" size={28}/><section><h3>A fresh universe daily</h3><p>Same mission. See how far you go.</p></section></div><div className="daily-reset-note">NEXT MISSION AT<br/><span>MIDNIGHT · NEW YORK</span></div></div>
    <Footer preferences={preferences} source={data?.source.demo !== false ? 'Demo valuations' : data.source.name} onSource={() => setModal('source')}/>
    {modal === 'help' && <HowToPlay onClose={closeModal}/>} {modal === 'source' && <SourceInfo onClose={closeModal}/>}
  </div>;
}
