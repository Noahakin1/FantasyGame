import type { NextConfig } from 'next';
const config: NextConfig = { serverExternalPackages: ['node:sqlite', 'postgres'], devIndicators: false };
export default config;
