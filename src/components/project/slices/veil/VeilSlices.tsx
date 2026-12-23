// Veil's still blocks of the case study (texts and pictures come from scripts/brand/build-content.mjs, veilData):
//   VeilComic  the same declaration made twice in one match, as a printed page of four panels
//   VeilCourt  the six sigils, with what each declares and blocks
//   VeilChair  the same moments on another player's phone, and the kinds of table
//   VeilEnd    the last screen of a match in two chairs, and the links to play
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { VeilImage, type VeilPicture } from './VeilImage';
import s from './veil.module.css';

export function VeilComic({ slice }: { slice: PrismicData }) {
  const { title, description, panels } = slice.primary as { title: string; description: string; panels: Array<{ image: VeilPicture; lead: string; text: string }> };
  return (
    <section className={cx(s.Veil, s.Comic)} data-slice-type={slice.slice_type}>
      <div className={s.ComicHead}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <ol className={s.Panels}>
        {panels.map(({ image, lead, text }) => (
          <li key={image.url}>
            <figure>
              <div className={s.Shot}>
                <VeilImage image={image} sizes="(min-width: 1920px) 1030px, (min-width: 800px) 54vw, 100vw" />
              </div>
              <figcaption>
                <strong className={s.Name}>{lead}</strong>
                {text}
              </figcaption>
            </figure>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function VeilCourt({ slice }: { slice: PrismicData }) {
  const { title, description, sigils } = slice.primary as { title: string; description: string; sigils: Array<{ id: string; name: string; declares: string | null; blocks: string | null; note: string | null }> };
  return (
    <section className={s.Veil} data-slice-type={slice.slice_type}>
      <div className={s.CourtHead}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <ul className={s.Court}>
        {sigils.map(({ id, name, declares, blocks, note }) => (
          <li key={id}>
            <div className={s.Card}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/projects/veil/cartas/${id}.svg`} width={240} height={320} alt="" loading="lazy" decoding="async" />
            </div>
            <h3 className={s.Name}>{name}</h3>
            <dl className={s.Powers}>
              {declares && (
                <div>
                  <dt>Declara</dt>
                  <dd>{declares}</dd>
                </div>
              )}
              {blocks && (
                <div>
                  <dt>Bloqueia</dt>
                  <dd>{blocks}</dd>
                </div>
              )}
              {note && (
                <div>
                  <dt>Variante</dt>
                  <dd>{note}</dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function VeilChair({ slice }: { slice: PrismicData }) {
  const { title, paragraphs, tables, phones } = slice.primary as {
    title: string;
    paragraphs: string[];
    tables: Array<{ name: string; text: string }>;
    phones: Array<{ image: VeilPicture; caption: string }>;
  };
  return (
    <section className={cx(s.Veil, s.Chair)} data-slice-type={slice.slice_type}>
      <div className={s.ChairText}>
        <h2 className={s.Title}>{title}</h2>
        {paragraphs.map((t) => (
          <p key={t}>{t}</p>
        ))}
        <dl className={s.Tables}>
          {tables.map(({ name, text }) => (
            <div key={name}>
              <dt className={s.Name}>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={s.Phones}>
        {phones.map(({ image, caption }) => (
          <figure key={image.url} className={s.Phone}>
            <VeilImage image={image} sizes="(min-width: 1024px) 23vw, 45vw" />
            <figcaption>{caption}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function VeilEnd({ slice }: { slice: PrismicData }) {
  const { title, description, links, screens } = slice.primary as {
    title: string;
    description: string;
    links: Array<{ text: string; href: string }>;
    screens: [VeilPicture, VeilPicture];
  };
  return (
    <section className={cx(s.Veil, s.End)} data-slice-type={slice.slice_type}>
      <div className={s.EndText}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
        <div className={s.Plates}>
          {links.map(({ text, href }, i) => (
            <a key={href} className={cx(s.Plate, i === 0 && s.Plate__Primary)} href={href} target="_blank" rel="noreferrer">
              {text}
            </a>
          ))}
        </div>
      </div>
      <div className={s.Screens}>
        <VeilImage image={screens[0]} sizes="(min-width: 1280px) 58vw, 88vw" />
        <VeilImage image={screens[1]} sizes="(min-width: 1280px) 15vw, 23vw" />
      </div>
    </section>
  );
}
