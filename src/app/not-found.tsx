import Link from 'next/link';
import { Orbit } from 'lucide-react';
export default function NotFound() { return <main className="loading-state" style={{ minHeight: '100svh' }}><Orbit size={40}/><h1>This orbit is uncharted.</h1><p>The page you’re looking for is outside our flight path.</p><Link href="/" className="primary-button">Return to Earth</Link></main>; }
