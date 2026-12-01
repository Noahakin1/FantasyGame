'use client';
import { Orbit } from 'lucide-react';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { return <main className="loading-state" style={{ minHeight: '100svh' }}><Orbit size={40}/><h1>We lost contact for a moment.</h1><p>Your flight is saved. Reconnect to continue.</p><button onClick={reset} className="primary-button">Reconnect</button><a className="return-link" href="/">Return to flight deck</a></main>; }
