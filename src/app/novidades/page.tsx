// /novidades: the Olwtelet Productions publication (project updates and future launches). Content:
// src/content/novidades.ts; composition: src/components/news/NewsIndex.tsx. Server-rendered at build time.
import type { Metadata } from 'next';
import { NewsIndex } from '@/components/news/NewsIndex';
import { newsIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = newsIndexMetadata();

export default function NovidadesPage() {
  return <NewsIndex />;
}
