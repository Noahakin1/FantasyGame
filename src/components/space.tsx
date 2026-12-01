'use client';
import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { destination } from '@/lib/game-config';
export function Ship({ boost = false, reduced = false, small = false }: { boost?: boolean; reduced?: boolean; small?: boolean }) {
  return <motion.div className={`ship ${boost ? 'ship-boost' : ''} ${small ? 'ship-small' : ''}`} animate={reduced ? {} : { y: [0, -12, 0], rotate: [-3, 1, -3] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
    <svg viewBox="0 0 160 240" fill="none" aria-label="TradeOrbit spaceship" role="img">
      <defs><linearGradient id="hull" x1="44" y1="70" x2="120" y2="110" gradientUnits="userSpaceOnUse"><stop stopColor="#879bb9"/><stop offset=".42" stopColor="#f0f5ff"/><stop offset=".6" stopColor="#cddbf0"/><stop offset="1" stopColor="#536580"/></linearGradient><linearGradient id="fin" x1="27" y1="130" x2="65" y2="180" gradientUnits="userSpaceOnUse"><stop stopColor="#b0c4e5"/><stop offset="1" stopColor="#2e4368"/></linearGradient><linearGradient id="flame" x1="80" y1="164" x2="80" y2="235" gradientUnits="userSpaceOnUse"><stop stopColor="white"/><stop offset=".24" stopColor="#b8c7ff"/><stop offset=".65" stopColor="#8770fc" stopOpacity=".8"/><stop offset="1" stopColor="#7961ff" stopOpacity="0"/></linearGradient><radialGradient id="window"><stop stopColor="#a4dcff"/><stop offset=".55" stopColor="#547cd7"/><stop offset="1" stopColor="#1b325f"/></radialGradient><filter id="exhaust"><feGaussianBlur stdDeviation="5"/></filter></defs>
      <path className="exhaust-glow" d="M64 163Q80 270 96 163Z" fill="#927bff" filter="url(#exhaust)"/>
      <path className="exhaust-core" d="M70 163Q80 246 90 163Z" fill="url(#flame)"/>
      <path d="M58 98L28 150L26 177L66 152Z" fill="url(#fin)" stroke="#8094b7" strokeWidth=".6"/>
      <path d="M102 98L132 150L134 177L94 152Z" fill="url(#fin)" stroke="#8094b7" strokeWidth=".6"/>
      <path d="M80 23C49 55 48 112 61 153H99C112 112 111 55 80 23Z" fill="url(#hull)"/>
      <path d="M80 23C64 40 57 60 54 78H106C103 60 96 40 80 23Z" fill="#d6e3f6"/>
      <path d="M80 24V151" stroke="white" strokeOpacity=".18"/>
      <circle cx="80" cy="91" r="17" fill="#293a57" stroke="#8296b9" strokeWidth="3"/><circle cx="80" cy="91" r="12" fill="url(#window)"/><path d="M74 85Q77 81 83 83" stroke="#d1edff" strokeWidth="2" strokeLinecap="round"/>
      <path d="M63 153H97L93 167H67Z" fill="#405277"/><path d="M67 164H93" stroke="#dbdfff" strokeWidth="3"/><path d="M80 128L74 155L80 173L86 155Z" fill="#8fa6d0"/><rect x="34" y="152" width="3" height="8" rx="1.5" fill="#bdcaff"/><rect x="123" y="152" width="3" height="8" rx="1.5" fill="#bdcaff"/>
    </svg>
  </motion.div>;
}
function Earth() {
  return <svg className="earth-svg" viewBox="0 0 500 500" aria-hidden="true">
    <defs>
      <radialGradient id="ocean" cx="30%" cy="18%" r="82%"><stop stopColor="#294e86"/><stop offset=".48" stopColor="#122b51"/><stop offset=".85" stopColor="#050c1c"/><stop offset="1" stopColor="#01040b"/></radialGradient>
      <radialGradient id="shade" cx="24%" cy="16%" r="85%"><stop offset=".23" stopColor="#344e70" stopOpacity="0"/><stop offset=".7" stopColor="#01040d" stopOpacity=".3"/><stop offset="1" stopColor="#000109" stopOpacity=".98"/></radialGradient>
      <radialGradient id="atmosphere"><stop offset=".90" stopColor="#568edf" stopOpacity="0"/><stop offset=".97" stopColor="#72aeff" stopOpacity=".26"/><stop offset="1" stopColor="#84b4ff" stopOpacity="0"/></radialGradient>
      <clipPath id="planet-mask"><circle cx="250" cy="250" r="219"/></clipPath>
      <filter id="terrain"><feTurbulence type="fractalNoise" baseFrequency=".038" numOctaves="4" seed="12" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="12" xChannelSelector="R" yChannelSelector="G"/></filter>
      <filter id="clouds"><feTurbulence type="fractalNoise" baseFrequency=".014 .048" numOctaves="5" seed="6"/><feColorMatrix values="0 0 0 0 .65  0 0 0 0 .78  0 0 0 0 .92  0 0 0 1.7 -.85"/><feGaussianBlur stdDeviation=".8"/></filter>
    </defs>
    <circle cx="250" cy="250" r="242" fill="url(#atmosphere)"/><circle cx="250" cy="250" r="220" fill="url(#ocean)" stroke="#729adc" strokeOpacity=".42"/>
    <g clipPath="url(#planet-mask)">
      <g fill="#42615f" opacity=".88" filter="url(#terrain)"><path d="M37 135L69 98L110 76L141 90L155 121L179 119L186 147L173 164L191 181L184 202L160 204L148 230L126 239L122 270L109 274L96 247L79 221L71 197L49 175Z"/><path d="M131 258L160 252L181 273L211 281L219 303L208 329L198 365L177 387L165 418L149 420L139 391L151 366L136 337L143 310L131 291Z"/><path d="M236 69L263 58L281 77L288 103L260 121L244 102Z"/><path d="M287 142L312 111L343 116L362 105L395 126L422 128L447 151L446 180L425 193L411 213L385 211L377 230L355 209L345 182L320 177L307 158Z"/><path d="M290 183L322 181L346 204L355 237L340 256L329 286L310 299L295 273L282 249L271 219Z"/><path d="M386 314L415 297L440 320L431 349L400 357L380 339Z"/></g>
      <rect x="25" y="25" width="450" height="450" filter="url(#clouds)" opacity=".34"/>
      <circle cx="250" cy="250" r="220" fill="url(#shade)"/>
      <ellipse cx="234" cy="41" rx="126" ry="19" fill="#c2d8f5" opacity=".2"/>
    </g>
  </svg>;
}
export function Space({ score = 0, boost = false, reduced = false, variant = 'home' }: { score?: number; boost?: boolean; reduced?: boolean; variant?: 'home' | 'game' | 'results' | 'subtle' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ boost, score, reduced });
  useEffect(() => { state.current = { boost, score, reduced }; }, [boost, score, reduced]);
  useEffect(() => {
    const canvas = canvasRef.current; const ctx = canvas?.getContext('2d'); if (!canvas || !ctx) return;
    let width = innerWidth, height = innerHeight, frame = 0, last = 0;
    const stars = Array.from({ length: 150 }, (_, i) => ({ x: ((i * 7919 + 17) % 10000) / 10000, y: ((i * 3571 + 71) % 10000) / 10000, size: .4 + (i % 7) / 7 * 1.25, alpha: .18 + (i % 9) / 12 }));
    const resize = () => { width = innerWidth; height = innerHeight; const dpr = Math.min(devicePixelRatio, 2); canvas.width = width * dpr; canvas.height = height * dpr; canvas.style.width = width + 'px'; canvas.style.height = height + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }; resize();
    const render = (time: number) => { const dt = Math.min(time - last || 16, 40); last = time; ctx.clearRect(0, 0, width, height);
      stars.forEach((star, i) => { const speed = state.current.reduced ? 0 : (state.current.boost ? 0.0006 : 0.000007 + state.current.score / 7000 * 0.000025) * dt * star.size; star.y = (star.y + speed) % 1; const x = star.x * width, y = star.y * height; ctx.globalAlpha = star.alpha * (state.current.reduced ? 1 : .75 + Math.sin(time / 2300 + i) * .25); ctx.fillStyle = i % 5 ? '#b5c7ee' : '#9a89e9'; if (state.current.boost && !state.current.reduced) { ctx.fillRect(x, y, star.size, 12 + star.size * 15); } else { ctx.beginPath(); ctx.arc(x, y, star.size, 0, Math.PI * 2); ctx.fill(); } });
      frame = requestAnimationFrame(render);
    }; frame = requestAnimationFrame(render); addEventListener('resize', resize); return () => { cancelAnimationFrame(frame); removeEventListener('resize', resize); };
  }, []);
  const stage = Math.floor(score / 500);
  return <div className={`space-scene scene-${variant} stage-${Math.min(14, stage)} ${reduced ? 'reduced-motion' : ''}`} aria-hidden="true">
    <div className="nebula nebula-one"/><div className="nebula nebula-two"/><canvas ref={canvasRef} className="starfield"/>
    {variant !== 'subtle' && <>
      <div className="orbital-path path-one"/><div className="orbital-path path-two"/>
      <motion.div className="earth" animate={{ opacity: score < 1500 ? 1 : 0, y: score < 1500 ? score / 8 : 320 }} transition={{ duration: reduced ? 0 : 2.5 }}><Earth/></motion.div>
      <div className={`distant-planet ${stage >= 4 ? 'planet-mars' : ''} ${stage >= 6 ? 'planet-jupiter' : ''} ${stage >= 8 ? 'planet-neptune' : ''}`}>{stage === 7 && <div className="saturn-ring"/>}</div>
      {stage >= 5 && <div className="asteroids"><i/><i/><i/><i/><i/><i/></div>}
      {stage >= 10 && <div className="deep-galaxy"/>}
      <div className="ship-position"><div className={`ship-aura ${boost ? 'aura-boost' : ''}`}/><Ship boost={boost} reduced={reduced}/><div className="ship-crosshair"><i/><i/><i/><i/></div></div>
      <div className="planet-label"><span className="coordinate-line"/><small>YOU ARE HERE</small><span>{destination(score)}</span><em>{score === 0 ? 'Your journey starts here.' : 'A little farther. A little wiser.'}</em></div>
    </>}
  </div>;
}
