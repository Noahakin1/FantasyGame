import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'TradeOrbit — Great trades. Greater distances.', description: 'Seven fantasy football decisions. One daily space mission. How far can your knowledge take you?' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en" data-scroll-behavior="smooth"><body>{children}</body></html>; }
