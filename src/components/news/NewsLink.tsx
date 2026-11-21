'use client';
// A link inside Novidades, by destination: an address outside the site opens in a new tab; Contato opens the contact
// modal over the post (next/link to the intercepted /contato route, with the click sound, as the bottom navigation
// does); any other page goes through the page transition (TransitionLink).
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOptionalSound } from '@/components/providers/SoundProvider';
import { TransitionLink } from '@/components/transition/TransitionLink';
import { ROUTES } from '@/lib/theme';
import s from './news.module.css';

export function NewsLink({ href, external, className, children }: { href: string; external?: boolean; className?: string; children: ReactNode }) {
  const sound = useOptionalSound();
  if (external) {
    return (
      <a className={className} href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <span className={s.VisuallyHidden}> (abre em uma nova aba)</span>
      </a>
    );
  }
  if (href === ROUTES.contact) {
    return (
      <Link className={className} href={href} onClick={() => void sound?.playClip('click')}>
        {children}
      </Link>
    );
  }
  return (
    <TransitionLink className={className} href={href}>
      {children}
    </TransitionLink>
  );
}

export default NewsLink;
