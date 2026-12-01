'use client';
import { useCallback, useEffect, useState } from 'react';
import { Space } from './space';
import { api, Footer, Header, HowToPlay, SourceInfo, usePreferences } from './ui';
export function PageShell({ children }: { children: React.ReactNode }) {
  const preferences = usePreferences(); const [modal, setModal] = useState<'help' | 'source' | null>(null); const close = useCallback(() => setModal(null), []);
  const [source, setSource] = useState('Valuation sources');
  useEffect(() => { api<{ source: { demo: boolean; name: string } }>('home').then(d => setSource(d.source.demo ? 'Demo valuations' : d.source.name)).catch(() => {}); }, []);
  return <div className="app-shell"><Space variant="subtle" reduced={preferences.reduced}/><Header onHelp={() => setModal('help')}/>{children}<Footer preferences={preferences} source={source} onSource={() => setModal('source')}/>{modal === 'help' && <HowToPlay onClose={close}/>} {modal === 'source' && <SourceInfo onClose={close}/>}</div>;
}
