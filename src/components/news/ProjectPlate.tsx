// The plate behind a post's image: the project's own colours (src/content/brand.ts) and a motif drawn from the project.
// Filmes HD Online Grátis: the perforations of a film strip along both edges. Veil: the lines of a board, the geometry
// of its presentation composition. Any other project: its colour alone. Decorative (aria-hidden): the image inside
// carries the description.
import type { CSSProperties, ReactNode } from 'react';
import { PROJECTS } from '@/content/brand';
import { cx } from '@/lib/cx';
import s from './news.module.css';

const MOTIF: Record<string, 'perforations' | 'board'> = {
  'filmes-hd-online-gratis': 'perforations',
  veil: 'board',
};

export function ProjectPlate({ project, children, className }: { project: string; children: ReactNode; className?: string }) {
  const p = PROJECTS.find((x) => x.uid === project);
  const motif = MOTIF[project];
  const style = { '--plate-bg': p?.theme.secondaryColor ?? '#202020', '--plate-ink': p?.theme.primaryColor ?? '#FFFFFF' } as CSSProperties;
  return (
    <div className={cx(s.Plate, motif === 'perforations' && s.PlatePerforations, motif === 'board' && s.PlateBoard, className)} style={style}>
      {motif === 'perforations' && (
        <>
          <span className={cx(s.Perforations, s.PerforationsTop)} aria-hidden="true" />
          <span className={cx(s.Perforations, s.PerforationsBottom)} aria-hidden="true" />
        </>
      )}
      <div className={s.PlateInner}>{children}</div>
    </div>
  );
}

export default ProjectPlate;
