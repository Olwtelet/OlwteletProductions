import type { NextConfig } from 'next';

/**
 * Content Security Policy: every image, video, model and font of the site is served from its own origin (/brand/**,
 * /projects/**, /assets/**, /fonts/**); the only third-party hosts are the Adobe Fonts kit (ballinger-mono).
 * The Google tag hosts are allowed only when the tag is configured (NEXT_PUBLIC_GA_ID, see src/app/layout.tsx).
 * `upgrade-insecure-requests` only when the public origin is https (NEXT_PUBLIC_SITE_URL), so plain-http local
 * servers keep working. Production only: `next dev` needs eval for React's dev tooling.
 */
function contentSecurityPolicy(): string {
  const ga = !!process.env.NEXT_PUBLIC_GA_ID;
  const gaScript = ga ? ' https://www.googletagmanager.com' : '';
  const gaConnect = ga ? ' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com' : '';
  const gaImg = ga ? ' https://*.google-analytics.com https://*.googletagmanager.com' : '';
  const https = (process.env.NEXT_PUBLIC_SITE_URL || '').startsWith('https://');
  return [
    "default-src 'self'",
    "worker-src 'self' blob:",
    `script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'${gaScript}`,
    "style-src 'self' 'unsafe-inline' https://use.typekit.net https://p.typekit.net",
    "font-src 'self' https://use.typekit.net https://p.typekit.net",
    `connect-src 'self'${gaConnect}`,
    `img-src 'self' blob: data:${gaImg} https://p.typekit.net`,
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

const isProd = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets a verification build live beside the main one (e.g. NEXT_DIST_DIR=.next-verify next build &&
  // NEXT_DIST_DIR=.next-verify next start -p 3002) without touching the running servers' .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: false,
  images: { unoptimized: true },
  // /api/img reads the source images from public/ through the filesystem of its own function (on Vercel, /var/task).
  // The tracer already finds them from path.join(process.cwd(), 'public') (MEASURED 2026-11-19: 324 images in
  // route.js.nft.json); this keeps them in that function even if the code stops being analyzable that way.
  outputFileTracingIncludes: {
    '/api/img': ['./public/**/*.{jpg,jpeg,png,webp,avif,gif,svg}'],
  },
  // the route's local disk cache (.cache/img) is runtime data, never part of the function
  outputFileTracingExcludes: {
    '/api/img': ['./.cache/**/*'],
  },
  // keep the dev "N" route indicator out of the visual comparisons (scripts/compare.mjs)
  devIndicators: false,
  async redirects() {
    // Public URLs in Portuguese (owner's request, 2026-11-21): every former English page URL answers 308 to its
    // equivalent, straight to the final page (no chains). /companhia has no page of its own: Estúdio is the default.
    // Redirects run before public/ files (node_modules/next/dist/docs/01-app/03-api-reference/05-config/
    // 01-next-config-js/redirects.md), and the projects' media live at /projects/<uid>/<file>: the project rule takes
    // exactly ONE segment without a dot, so /projects/veil goes to /projetos/veil and /projects/veil/x.jpg is served.
    return [
      { source: '/companhia', destination: '/companhia/estudio', permanent: true },
      { source: '/about', destination: '/companhia/estudio', permanent: true },
      { source: '/about/studio', destination: '/companhia/estudio', permanent: true },
      { source: '/about/process', destination: '/companhia/processo', permanent: true },
      { source: '/projects/:uid([^/.]+)', destination: '/projetos/:uid', permanent: true },
      { source: '/contact', destination: '/contato', permanent: true },
      { source: '/privacy-policy', destination: '/politica-de-privacidade', permanent: true },
      // the sharing image until 2026-12-25: links shared before it still ask for that address
      { source: '/brand/og.png', destination: '/brand/og-olwtelet.jpg', permanent: true },
      // the same for Veil's, until 2026-12-26
      { source: '/brand/og-veil.jpg', destination: '/brand/og-veil-corte.jpg', permanent: true },
      // the post that said Veil had no public version gave way to the launch post (2026-12-23)
      { source: '/novidades/veil-em-desenvolvimento', destination: '/novidades/veil-no-ar', permanent: true },
    ];
  },
  async rewrites() {
    return [
      // /index and /index?<query> answer 200 with the home document; the URL stays /index.
      { source: '/index', destination: '/' },
    ];
  },
  async headers() {
    if (!isProd) return [];
    return [
      { source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: contentSecurityPolicy() }] },
      { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
    ];
  },
};

export default nextConfig;
