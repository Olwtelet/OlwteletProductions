// A Novidades image: responsive sizes through /api/img (sharp), real dimensions for the aspect ratio (no layout shift),
// lazy below the fold. Server component.
import type { NewsImage as Image } from '@/content/novidades';
import { imageUrl } from '@/lib/media';

const WIDTHS = [480, 768, 1080, 1440, 1920, 2400];

export function NewsImage({ image, sizes, eager = false, className }: { image: Image; sizes: string; eager?: boolean; className?: string }) {
  const widths = WIDTHS.filter((w) => w < image.width);
  widths.push(Math.min(image.width, 2400));
  const srcSet = [...new Set(widths)].map((w) => `${imageUrl(image.src, { w, fit: 'max' })} ${w}w`).join(', ');
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={imageUrl(image.src, { w: Math.min(1440, image.width), fit: 'max' })}
      srcSet={srcSet}
      sizes={sizes}
      width={image.width}
      height={image.height}
      alt={image.alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  );
}

export default NewsImage;
