import path from 'node:path';
import type { NextConfig } from 'next';

// Fail closed: production builds MUST NOT run in mock mode.
if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_API_MODE === 'mock') {
  throw new Error(
    'Production build blocked: NEXT_PUBLIC_API_MODE=mock is forbidden when NODE_ENV=production. Set NEXT_PUBLIC_API_MODE=gateway (or leave unset to default to gateway).'
  );
}

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
const isStaticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  images: { unoptimized: true },
  outputFileTracingRoot: path.join(process.cwd()),
  ...(basePath ? { basePath } : {}),
  ...(isStaticExport ? { output: 'export', trailingSlash: true } : {}),
};

export default nextConfig;
