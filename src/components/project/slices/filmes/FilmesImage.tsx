// Pictures of the Filmes blocks: responsive through the site's own resizer (/api/img), with the real size declared. `tall`
// is the phone's own capture, for narrow screens.
import { imageUrl } from '@/lib/media';

export interface FilmesPicture {
  url: string;
  width: number;
  height: number;
  alt: string;
  tall?: { url: string; width: number; height: number };
}

const WIDTHS = [480, 780, 1100, 1600, 2280];
const at = (url: string, w: number) => imageUrl(url, { w, fit: 'max', q: 82 });
const set = (url: string, width: number) =>
  WIDTHS.filter((w) => w < width)
    .concat(width)
    .map((w) => `${at(url, w)} ${w}w`)
    .join(', ');

export function FilmesImage({ image, sizes, eager }: { image: FilmesPicture; sizes: string; eager?: boolean }) {
  const { url, width, height, alt, tall } = image;
  return (
    <picture>
      {tall && <source media="(max-width: 699px)" srcSet={set(tall.url, tall.width)} sizes="100vw" width={tall.width} height={tall.height} />}
      <img src={at(url, Math.min(1600, width))} srcSet={set(url, width)} sizes={sizes} width={width} height={height} alt={alt} loading={eager ? undefined : 'lazy'} decoding="async" />
    </picture>
  );
}
