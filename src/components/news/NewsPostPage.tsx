// /novidades/<slug>: one post of the publication. Server component; the content is src/content/novidades.ts.
//   top        the way back to Novidades and the post's place in the publication ("Publicação 01 de 02")
//   header     project, kind and (only when real) date; the title; the standfirst
//   cover      the post's image on its project's plate, as wide as the page
//   body       the project's fact sheet in the margin (from src/content/brand.ts) and the text column with its figures
//   end        the post's links, the other posts of the publication and the way back
import Footer from '@/components/footer/Footer';
import { PageContainer, PageWrapper } from '@/components/ui/layout';
import { CATEGORIES, KINDS, PROJECTS, STATUS_LABEL } from '@/content/brand';
import { NEWS_KIND_LABEL, NEWS_POSTS, type NewsBlock, type NewsPost } from '@/content/novidades';
import { cx } from '@/lib/cx';
import { newsPostPath, projectPath, ROUTES } from '@/lib/theme';
import { TransitionLink } from '@/components/transition/TransitionLink';
import { Kicker } from './NewsIndex';
import { NewsImage } from './NewsImage';
import { NewsLink } from './NewsLink';
import { ProjectPlate } from './ProjectPlate';
import { RevealOnView, RevealRoot } from './Reveal';
import { padNumber } from './format';
import s from './news.module.css';

function Block({ block, project }: { block: NewsBlock; project: string }) {
  switch (block.type) {
    case 'heading':
      return <h2 className={s.BodyHeading}>{block.text}</h2>;
    case 'paragraph':
      return <p className={s.BodyParagraph}>{block.text}</p>;
    case 'note':
      return <p className={s.BodyNote}>{block.text}</p>;
    case 'figure':
      return (
        <figure className={cx(s.BodyFigure, block.wide && s.BodyFigureWide)}>
          <RevealOnView>
            <ProjectPlate project={project}>
              <NewsImage image={block.image} sizes={block.wide ? '(min-width: 1024px) min(59vw, 1160px), 100vw' : '(min-width: 1024px) min(49vw, 612px), 100vw'} />
            </ProjectPlate>
          </RevealOnView>
          {block.image.caption && <figcaption className={s.Caption}>{block.image.caption}</figcaption>}
        </figure>
      );
    case 'pair':
      return (
        <figure className={cx(s.BodyFigure, s.BodyPair)}>
          <RevealOnView>
            <ProjectPlate project={project}>
              <div className={s.PairImages}>
                {block.images.map((im) => (
                  <NewsImage key={im.src} image={im} sizes="(min-width: 1024px) 20vw, 45vw" />
                ))}
              </div>
            </ProjectPlate>
          </RevealOnView>
          {block.caption && <figcaption className={s.Caption}>{block.caption}</figcaption>}
        </figure>
      );
  }
}

function Facts({ project }: { project: string }) {
  const p = PROJECTS.find((x) => x.uid === project);
  if (!p) return null;
  return (
    <aside className={s.Facts} aria-labelledby="ficha">
      <h2 className={s.FactsTitle} id="ficha">
        Ficha do projeto
      </h2>
      <dl className={s.FactsList}>
        <div>
          <dt>Projeto</dt>
          <dd>
            <TransitionLink href={projectPath(p.uid)}>{p.title}</TransitionLink>
          </dd>
        </div>
        <div>
          <dt>Tipo</dt>
          <dd>{KINDS[p.kind]}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{STATUS_LABEL[p.status]}</dd>
        </div>
        <div>
          <dt>Categorias</dt>
          <dd>{p.categories.map((c) => CATEGORIES[c]).join(', ')}</dd>
        </div>
        {p.url && (
          <div>
            <dt>Endereço</dt>
            <dd>
              <NewsLink href={p.url} external>
                {p.urlLabel ?? p.url}
              </NewsLink>
            </dd>
          </div>
        )}
      </dl>
    </aside>
  );
}

export function NewsPostPage({ post }: { post: NewsPost }) {
  const index = NEWS_POSTS.findIndex((p) => p.slug === post.slug);
  const others = NEWS_POSTS.map((p, i) => ({ p, i })).filter(({ p }) => p.slug !== post.slug);
  return (
    <PageContainer className={s.Page}>
      <PageWrapper>
        <RevealRoot as="article" className={s.Post}>
          <div className={s.PostTop}>
            <TransitionLink href={ROUTES.news} className={s.BackLink}>
              Voltar para Novidades
            </TransitionLink>
            <p className={s.PostPlace}>
              Publicação {padNumber(index + 1)} de {padNumber(NEWS_POSTS.length)}
            </p>
          </div>

          <header className={s.PostHeader}>
            <Kicker post={post} className={s.PostKicker} />
            <h1 className={s.PostTitle}>{post.title}</h1>
            <p className={s.PostStandfirst}>{post.standfirst}</p>
          </header>

          <figure className={s.PostCover}>
            <ProjectPlate project={post.project} className={s.PostCoverPlate}>
              <NewsImage image={post.cover} eager sizes="(min-width: 1024px) 92vw, 100vw" />
            </ProjectPlate>
            {post.cover.caption && <figcaption className={s.Caption}>{post.cover.caption}</figcaption>}
          </figure>

          <div className={s.PostBody}>
            <Facts project={post.project} />
            <div className={s.PostText}>
              {post.body.map((b, i) => (
                <Block key={i} block={b} project={post.project} />
              ))}
              {post.links.length > 0 && (
                <ul className={s.PostLinks}>
                  {post.links.map((l) => (
                    <li key={l.href}>
                      <NewsLink href={l.href} external={l.external} className={s.PostLinkButton}>
                        {l.text}
                      </NewsLink>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <nav className={s.More} aria-labelledby="mais-novidades">
            <h2 className={s.MoreTitle} id="mais-novidades">
              Mais em Novidades
            </h2>
            {others.length > 0 ? (
              <ol className={s.ContentsList}>
                {others.map(({ p, i }) => (
                  <li key={p.slug} className={s.ContentsItem}>
                    <TransitionLink href={newsPostPath(p.slug)} className={s.ContentsLink}>
                      <span className={s.ContentsNumber} aria-hidden="true">
                        {padNumber(i + 1)}
                      </span>
                      <span className={s.ContentsEntryTitle}>{p.title}</span>
                      <span className={s.ContentsMeta}>
                        <span>{PROJECTS.find((x) => x.uid === p.project)?.title ?? p.project}</span>
                        <span>{NEWS_KIND_LABEL[p.kind]}</span>
                      </span>
                    </TransitionLink>
                  </li>
                ))}
              </ol>
            ) : null}
            <TransitionLink href={ROUTES.news} className={s.BackLink}>
              Voltar para Novidades
            </TransitionLink>
          </nav>
        </RevealRoot>
        <Footer />
      </PageWrapper>
    </PageContainer>
  );
}

export default NewsPostPage;
