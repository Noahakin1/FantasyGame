'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Clock3, Compass, Info, Orbit, Rocket, Sparkles } from 'lucide-react';
import { Space } from '@/components/space';
import { api, ErrorNotice, Footer, Header, HowToPlay, Loading, playSound, SourceInfo, usePreferences } from '@/components/ui';
import { QuestionPanel } from '@/components/questions';
import { Results } from '@/components/results';
import { destination, fmt, MODE_NAMES, QUESTION_NAMES } from '@/lib/game-config';
import type { AnswerInput, SessionView } from '@/lib/types';
export default function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), router = useRouter(), preferences = usePreferences();
  const [session, setSession] = useState<SessionView | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [remaining, setRemaining] = useState(30), [boost, setBoost] = useState(false), [modal, setModal] = useState<'help' | 'source' | null>(null), [milestone, setMilestone] = useState('');
  const closeModal = useCallback(() => setModal(null), []); const offset = useRef(0), lock = useRef(false), boostTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const apply = useCallback((s: SessionView) => { offset.current = s.serverNow - Date.now(); setSession(s); try { localStorage.setItem('to-session', s.id); } catch {} }, []);
  const load = useCallback(() => { setError(''); return api<SessionView>('session/' + id).then(apply).catch(e => setError(e.message)); }, [id, apply]);
  useEffect(() => { void load(); return () => { if (boostTimeout.current) clearTimeout(boostTimeout.current); }; }, [load]);
  const total = session?.answers.reduce((sum, a) => sum + a.evaluation.score, 0) ?? 0;
  const distance = session?.answers.reduce((sum, a) => sum + a.evaluation.distance, 0) ?? 0;
  const submit = useCallback(async (answer: AnswerInput) => {
    if (!session || lock.current || session.status !== 'playing') return; lock.current = true; setBusy(true); setError('');
    try {
      const s = await api<SessionView>(`session/${id}/answer`, { index: session.index, answer });
      const latest = s.answers.find(a => a.index === session.index); const nextScore = s.answers.reduce((sum, a) => sum + a.evaluation.score, 0);
      apply(s); if (latest) { playSound(latest.evaluation.score, preferences.muted); setBoost(latest.evaluation.score >= 800); if (destination(nextScore) !== destination(total)) setMilestone(destination(nextScore)); if (boostTimeout.current) clearTimeout(boostTimeout.current); boostTimeout.current = setTimeout(() => { setBoost(false); setMilestone(''); }, 4000); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); lock.current = false; }
  }, [session, id, apply, preferences.muted, total]);
  useEffect(() => {
    if (!session || session.status !== 'playing') return;
    let expired = false;
    const tick = () => { const seconds = Math.max(0, Math.ceil((session.deadline - Date.now() - offset.current) / 1000)); setRemaining(seconds); if (seconds === 0 && !expired) { expired = true; void submit({ timeout: true }); } };
    tick(); const timer = setInterval(tick, 150); const focus = () => tick(); window.addEventListener('focus', focus); return () => { clearInterval(timer); window.removeEventListener('focus', focus); };
  }, [session, submit]);
  async function next() { if (!session || lock.current) return; lock.current = true; setBusy(true); setError(''); try { apply(await api<SessionView>(`session/${id}/advance`, { index: session.index })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); lock.current = false; } }
  async function practice() { if (!session) return; setBusy(true); try { const s = await api<SessionView>('session', { mode: session.challenge.mode, practice: true }); router.push('/play/' + s.id); } catch (e) { setError((e as Error).message); setBusy(false); } }
  const answer = session?.answers.find(a => a.index === session.index), q = session?.challenge.questions[session.index];
  return <div className="app-shell game-shell"><Space score={total} boost={boost} reduced={preferences.reduced} variant={session?.status === 'complete' ? 'results' : 'game'}/><Header compact streak={session?.streak} onHelp={() => setModal('help')}/>
    {!session ? <><Loading text="Preparing your flight…"/>{error && <div className="page-main"><ErrorNotice error={error} onRetry={load}/><Link href="/" className="return-link"><ArrowLeft size={14}/>Back to flight deck</Link></div>}</> : session.status === 'complete' ? <><Results session={session} onPractice={practice} busy={busy}/>{error && <ErrorNotice error={error}/>}</> : <>
      <div className="flight-hud"><div className="hud-question"><Compass size={21}/><div><small>{session.challenge.practice ? 'PRACTICE FLIGHT' : 'DAILY MISSION'}</small><b>Question {session.index + 1} <span className="muted">/ 7</span></b></div></div><div className={`hud-timer ${remaining <= 10 && session.status === 'playing' ? 'timer-low' : ''}`} aria-label={session.status === 'playing' ? `${remaining} seconds remaining` : 'Answer revealed'}><svg className="timer-dial" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="#a1a1cc1a" strokeWidth="1.5"/><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={`${session.status === 'playing' ? remaining / 30 * 94.25 : 94.25} 94.25`}/></svg>{session.status === 'playing' ? `0:${String(remaining).padStart(2, '0')}` : <Check size={17}/>}</div><div className="hud-score"><div><small>ACCURACY</small>{fmt(total)} <em>PTS</em></div><div><small>DISTANCE</small>{fmt(distance)} <em>KM</em></div></div></div>
      <main className="game-main"><div className="question-area"><div className="progress-track" aria-label={`Question ${session.index + 1} of 7`}>{session.challenge.questions.map((_, i) => { const a = session.answers.find(a => a.index === i); return <span key={i} className={a ? a.evaluation.score >= 800 ? 'good' : a.evaluation.score >= 400 ? 'okay' : 'poor' : i === session.index ? 'current' : ''}/>; })}</div><AnimatePresence mode="wait" initial={false}><motion.div key={`${session.index}-${session.status}`} initial={{ opacity: 0, y: preferences.reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: preferences.reduced ? 0 : -8 }} transition={{ duration: .25 }}>
        {session.status === 'playing' && q ? <QuestionPanel key={q.id} q={q} players={session.players} onSubmit={submit} busy={busy} draftKey={`to-draft:${id}:${session.index}`}/> : answer && q && <div className="question-panel reveal-panel" aria-live="polite"><div className="question-meta"><span>TRAJECTORY CONFIRMED</span><span className="difficulty-badge">{QUESTION_NAMES[q.kind]}</span></div><div className="reveal-icon">{answer.evaluation.score >= 800 ? <Sparkles size={22}/> : answer.evaluation.timedOut ? <Clock3 size={22}/> : <Orbit size={22}/>}</div><h1>{answer.evaluation.message}</h1><div className="reveal-score"><strong>+{fmt(answer.evaluation.score)}</strong><span>accuracy points</span></div><div className="reveal-distance"><Rocket size={13}/>+{fmt(answer.evaluation.distance)} orbit km</div><p className="reveal-explanation">{answer.evaluation.explanation}</p>
        {!['rank','compare'].includes(q.kind) && <div className="value-comparison"><div><small>{q.kind === 'auction' ? 'YOUR BUDGET' : 'TARGET / RECEIVE'}</small><strong>{fmt(answer.evaluation.targetValue)}</strong></div><div><small>{['decision','consensus'].includes(q.kind) ? 'YOU GIVE (ADJUSTED)' : 'YOUR VALUE (ADJUSTED)'}</small><strong>{fmt(answer.evaluation.submittedValue)}</strong></div></div>}
        {answer.evaluation.correctOrder && <div className="rank-reveal-label">Benchmark order · most to least valuable</div>}
        <div className="reveal-values">{(answer.evaluation.correctOrder ? answer.evaluation.correctOrder.map(id => answer.evaluation.values.find(v => v.id === id)!) : answer.evaluation.values).map(v => <div key={v.id}><span>{session.players.find(p => p.id === v.id)?.name ?? 'Unavailable player'}</span><strong>{fmt(v.value)}</strong></div>)}</div>
        {['decision','consensus'].includes(q.kind) && <div className="community-note">{answer.evaluation.community ? `${Math.round(answer.evaluation.community.accept / answer.evaluation.community.total * 100)}% accept · ${Math.round(answer.evaluation.community.decline / answer.evaluation.community.total * 100)}% decline · ${answer.evaluation.community.total} real local votes` : 'Community results appear after 5 real votes. No simulated voting data.'}</div>}
        <button className="primary-button full" disabled={busy} onClick={next}>{busy ? 'Charting the course…' : session.index === 6 ? 'See Your Final Destination' : 'Continue Your Journey'}<ArrowRight size={17}/></button></div>}
      </motion.div></AnimatePresence>{error && <ErrorNotice error={error} onRetry={load}/>}<div className="flight-context"><span><span className="status-dot"/>{MODE_NAMES[session.challenge.mode]}</span><button className="text-button" onClick={() => setModal('source')}><Info size={10}/>{session.source.demo ? 'Demo values' : session.source.name} · {new Date(session.source.asOf).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })}</button></div></div><AnimatePresence>{milestone && <motion.div className="milestone-notice" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><span>NEW DESTINATION REACHED</span><strong>{milestone}</strong><small>Keep going, commander.</small></motion.div>}</AnimatePresence></main>
    </>}
    <Footer preferences={preferences} source={session?.source.demo === false ? session.source.name : 'Demo valuations'} onSource={() => setModal('source')}/>{modal === 'help' && <HowToPlay onClose={closeModal}/>} {modal === 'source' && <SourceInfo onClose={closeModal}/>}
  </div>;
}
