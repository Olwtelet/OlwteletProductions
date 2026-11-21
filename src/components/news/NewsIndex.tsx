// /novidades: the Olwtelet Productions publication. Server component; the content is src/content/novidades.ts.
//   nameplate  "Novidades" across the whole width, its rule, a strip with what the publication is and how many posts
//   índice     the numbered contents (the posts in order, the lead first), each with its project and kind
//   spreads    one per post, alternating composition: the lead with a large plate on the left, the next mirrored
//              with larger type and a smaller plate, and so on
import Footer from '@/components/footer/Footer';
import { PageContainer, PageWrapper } from '@/components/ui/layout';
import { PROJECTS } from '@/content/brand';
import { NEWS_KIND_LABEL, NEWS_POSTS, type NewsPost } from '@/content/novidades';
import { cx } from '@/lib/cx';
import { newsPostPath } from '@/lib/theme';
import { TransitionLink } from '@/components/transition/TransitionLink';
import { NewsImage } from './NewsImage';
import { ProjectPlate } from './ProjectPlate';
import { RevealOnView, RevealRoot } from './Reveal';
import { formatNewsDate, padNumber } from './format';
import s from './news.module.css';

const NAMEPLATE = 'Novidades';

function projectTitle(uid: string): string {
  return PROJECTS.find((p) => p.uid === uid)?.title ?? uid;
}

/** project, kind and (only when real) date of a post */
export function Kicker({ post, className }: { post: NewsPost; className?: string }) {
  return (
    <dl className={cx(s.Kicker, className)}>
      <div>
        <dt>Projeto</dt>
        <dd>{projectTitle(post.project)}</dd>
      </div>
      <div>
        <dt>Publicação</dt>
        <dd>{NEWS_KIND_LABEL[post.kind]}</dd>
      </div>
      {post.date && (
        <div>
          <dt>Data</dt>
          <dd>
            <time dateTime={post.date}>{formatNewsDate(post.date)}</time>
          </dd>
        </div>
      )}
    </dl>
  );
}

function Spread({ post, index }: { post: NewsPost; index: number }) {
  const href = newsPostPath(post.slug);
  const lead = index === 0;
  const mirrored = index % 2 === 1;
  return (
    <article className={cx(s.Spread, lead && s.SpreadLead, mirrored && s.SpreadMirrored)} aria-labelledby={`spread-${post.slug}`}>
      {/* the image repeats the title link: out of the tab order and hidden from assistive technology */}
      <TransitionLink href={href} className={s.SpreadMedia} tabIndex={-1} aria-hidden="true">
        <RevealOnView>
          <ProjectPlate project={post.project}>
            <NewsImage image={post.cover} eager={lead} sizes={lead ? '(min-width: 1024px) 64vw, 100vw' : '(min-width: 1024px) 52vw, 100vw'} />
          </ProjectPlate>
        </RevealOnView>
      </TransitionLink>
      <div className={s.SpreadText}>
        <span className={s.SpreadNumber} aria-hidden="true">
          {padNumber(index + 1)}
        </span>
        <Kicker post={post} />
        <h2 className={s.SpreadTitle} id={`spread-${post.slug}`}>
          <TransitionLink href={href}>{post.title}</TransitionLink>
        </h2>
        <p className={s.SpreadStandfirst}>{post.standfirst}</p>
        <TransitionLink href={href} className={s.ReadLink}>
          Ler a publicação
        </TransitionLink>
      </div>
    </article>
  );
}

export function NewsIndex() {
  const count = NEWS_POSTS.length;
  return (
    <PageContainer className={s.Page}>
      <PageWrapper>
        <RevealRoot className={s.Index}>
          <header className={s.Nameplate}>
            <h1 className={s.NameplateTitle} aria-label={NAMEPLATE}>
              {Array.from(NAMEPLATE).map((ch, i) => (
                <span key={i} className={s.NameplateLetter} style={{ animationDelay: `${0.05 * i}s` }} aria-hidden="true">
                  {ch}
                </span>
              ))}
            </h1>
            <div className={s.NameplateRule} aria-hidden="true" />
            <div className={s.NameplateStrip}>
              <p className={s.NameplateLede}>A publicação da Olwtelet Productions sobre os seus projetos: o que foi publicado, o que está em desenvolvimento e o que vier a ser lançado.</p>
              <p className={s.NameplateCount}>{count === 1 ? '1 publicação' : `${count} publicações`}</p>
            </div>
          </header>

          <nav className={s.Contents} aria-labelledby="indice">
            <h2 className={s.ContentsTitle} id="indice">
              Índice
            </h2>
            <ol className={s.ContentsList}>
              {NEWS_POSTS.map((post, i) => (
                <li key={post.slug} className={cx(s.ContentsItem, i % 2 === 1 && s.ContentsItemSmall)}>
                  <TransitionLink href={newsPostPath(post.slug)} className={s.ContentsLink}>
                    <span className={s.ContentsNumber} aria-hidden="true">
                      {padNumber(i + 1)}
                    </span>
                    <span className={s.ContentsEntryTitle}>{post.title}</span>
                    <span className={s.ContentsMeta}>
                      <span>{projectTitle(post.project)}</span>
                      <span>{NEWS_KIND_LABEL[post.kind]}</span>
                    </span>
                  </TransitionLink>
                </li>
              ))}
            </ol>
          </nav>

          <div className={s.Spreads}>
            {NEWS_POSTS.map((post, i) => (
              <Spread key={post.slug} post={post} index={i} />
            ))}
          </div>
        </RevealRoot>
        <Footer />
      </PageWrapper>
    </PageContainer>
  );
}

export default NewsIndex;
