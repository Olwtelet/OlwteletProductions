// Images of Veil's blocks: a responsive srcset through the site's own resizer (/api/img), lazy, with the real size
// declared so nothing moves while they load. Vector files (the cards) are served as they are.
import { imageUrl } from '@/lib/media';

export interface VeilPicture {
  url: string;
  width: number;
  height: number;
  alt: string;
}

const WIDTHS = [480, 780, 1100, 1600, 2280];

export function VeilImage({ image, sizes }: { image: VeilPicture; sizes: string }) {
  const { url, width, height, alt } = image;
  const widths = WIDTHS.filter((w) => w < width).concat(width);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageUrl(url, { w: Math.min(1600, width), fit: 'max', q: 80 })}
      srcSet={widths.map((w) => `${imageUrl(url, { w, fit: 'max', q: 80 })} ${w}w`).join(', ')}
      sizes={sizes}
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  );
}
