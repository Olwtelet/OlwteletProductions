// /novidades/<slug>: one post of the publication (src/content/novidades.ts). Static params over the posts; an unknown
// slug renders on demand and throws notFound() (404), like the project pages.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NewsPostPage } from '@/components/news/NewsPostPage';
import { getNewsPost, NEWS_POSTS } from '@/content/novidades';
import { newsPostMetadata } from '@/lib/seo';

type Params = { params: Promise<{ slug: string }> };

export const dynamicParams = true;

export function generateStaticParams() {
  return NEWS_POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  return newsPostMetadata(slug);
}

export default async function NovidadesPostPage({ params }: Params) {
  const { slug } = await params;
  const post = getNewsPost(slug);
  if (!post) notFound();
  return <NewsPostPage post={post} />;
}
