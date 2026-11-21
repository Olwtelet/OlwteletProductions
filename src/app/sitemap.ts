// sitemap.xml: the pages of the Olwtelet Productions site, from the content (projects of src/content/brand.ts and the
// pages of pages.json). URLs need the configured origin (NEXT_PUBLIC_SITE_URL or Vercel's production URL); without
// it the sitemap is empty rather than pointing at an invented address.
import type { MetadataRoute } from 'next';
import { PROJECTS, configuredOrigin } from '@/content/brand';
import { getPages } from '@/lib/content';
import { NEWS_POSTS } from '@/content/novidades';
import { newsPostPath, projectPath, ROUTES } from '@/lib/theme';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = configuredOrigin();
  if (!origin) return [];
  const pages = getPages()
    .filter((p) => p.inSitemap && p.route !== ROUTES.contact)
    .map((p) => p.route);
  // only final URLs (the old English ones answer a redirect, next.config.ts)
  const routes = ['/', ...PROJECTS.map((p) => projectPath(p.uid)), ...pages, ROUTES.news, ...NEWS_POSTS.map((p) => newsPostPath(p.slug)), ROUTES.contact];
  return [...new Set(routes)].map((route) => ({ url: `${origin}${route === '/' ? '' : route}` || origin }));
}
