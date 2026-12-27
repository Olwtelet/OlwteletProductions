// A text that changes in place without moving the page: every text it may show is laid out in the same grid cell, unseen
// and unread, so the cell always has the height of the longest one, at any width and text size.
import type { ReactNode } from 'react';
import s from './veil.module.css';

export function Steady({ all, children }: { all: ReactNode[]; children: ReactNode }) {
  return (
    <div className={s.Steady}>
      {all.map((x, i) => (
        <div key={i} className={s.Unseen} aria-hidden="true">
          {x}
        </div>
      ))}
      {children}
    </div>
  );
}
