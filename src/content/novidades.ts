// Novidades: the Olwtelet Productions publication (project updates and future launches). This file is the ONLY place
// to edit: add, change or remove a post here and the index (/novidades), the post page (/novidades/<slug>), the page
// theme, the sitemap and the transitions follow, with no change to the components and no generator to run.
//
// Rules for every post (owner's brief, 2026-11-21):
// - confirmed facts only: no invented updates, versions, dates, features, launch forecasts or gameplay captures;
// - `date` only when there is a real date (ISO yyyy-mm-dd); without one, leave it out and the pages show none;
// - `slug`: lower-case ASCII with hyphens, no accents (it is the URL; proper names such as Veil keep their spelling);
// - `project`: the uid of a project in src/content/brand.ts (title, status, type, link and colours come from there);
// - images: site-root paths under public/ with their real pixel size (they are resized through /api/img).
// The texts below restate what the project pages already publish (scripts/brand/build-content.mjs).

export type NewsKind = 'publicado' | 'desenvolvimento' | 'atualizacao' | 'lancamento';

/** how each kind of publication is named on the pages */
export const NEWS_KIND_LABEL: Record<NewsKind, string> = {
  publicado: 'Projeto publicado',
  desenvolvimento: 'Em desenvolvimento',
  atualizacao: 'Atualização',
  lancamento: 'Lançamento',
};

export interface NewsImage {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** shown under the image */
  caption?: string;
}

export type NewsBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  /** one image, as wide as the text column or the whole page */
  | { type: 'figure'; image: NewsImage; wide?: boolean }
  /** two images side by side (e.g. two phone captures) */
  | { type: 'pair'; images: [NewsImage, NewsImage]; caption?: string }
  /** a small note set apart from the text (provenance of the images, for example) */
  | { type: 'note'; text: string };

export interface NewsLink {
  text: string;
  href: string;
  /** an address outside the site (opens in a new tab) */
  external?: boolean;
}

export interface NewsPost {
  slug: string;
  title: string;
  project: string;
  kind: NewsKind;
  /** a real, confirmed date only (ISO yyyy-mm-dd); omit when there is none */
  date?: string;
  /** the opening paragraph, larger than the body */
  standfirst: string;
  cover: NewsImage;
  body: NewsBlock[];
  links: NewsLink[];
}

const FILMES = '/projects/filmes-hd-online-gratis';

/** Newest first: the first post is the lead of the index. */
export const NEWS_POSTS: readonly NewsPost[] = [
  {
    slug: 'filmes-hd-online-gratis-no-ar',
    title: 'Filmes HD Online Grátis está no ar',
    project: 'filmes-hd-online-gratis',
    kind: 'publicado',
    standfirst:
      'O primeiro projeto publicado da Olwtelet Productions é uma curadoria de cinema: uma programação de sessões escolhidas por quem assistiu aos filmes, exibidas ao vivo em uma sala do Discord.',
    cover: {
      src: `${FILMES}/d-home.jpg`,
      width: 2400,
      height: 1500,
      alt: 'Página inicial do Filmes HD Online Grátis com a sessão em destaque (captura de novembro de 2026)',
    },
    body: [
      { type: 'heading', text: 'A programação é a página inicial' },
      {
        type: 'paragraph',
        text: 'Cada sessão ocupa a tela com a data, o horário e a sala. A navegação acontece arrastando o conteúdo, rolando entre as sessões ou indo direto a um filme pelo menu.',
      },
      { type: 'paragraph', text: 'A programação também pode ser vista em outros modos e acompanhada por RSS.' },
      {
        type: 'figure',
        wide: true,
        image: { src: `${FILMES}/d-programacao.jpg`, width: 2400, height: 1500, alt: 'Programação em modo de cenas, com sessões exibidas e a navegação por arraste', caption: 'A programação em modo de cenas.' },
      },
      { type: 'heading', text: 'Uma página para cada sessão' },
      {
        type: 'paragraph',
        text: 'Cada sessão tem uma página própria, com sinopse, ficha técnica, elenco, galeria, trailer e uma série de leituras curtas sobre cenas do filme. A ficha da sessão reúne data, horário, sala, classificação etária e gêneros.',
      },
      {
        type: 'figure',
        image: { src: `${FILMES}/d-sessao.jpg`, width: 2400, height: 1500, alt: 'Página de uma sessão: imagem do filme, data da próxima sessão e título', caption: 'O topo da página de uma sessão.' },
      },
      { type: 'heading', text: 'Na sala' },
      {
        type: 'paragraph',
        text: 'O fim de cada sessão explica como participar: o dia e o horário, a sala no Discord e os combinados para assistir junto, como chegar alguns minutos antes, manter o microfone mudo e não dar spoiler no chat.',
      },
      {
        type: 'paragraph',
        text: 'O site não hospeda filmes. Ele apresenta a programação, os textos e as informações de cada sessão, e leva quem quiser participar até a sala.',
      },
      {
        type: 'pair',
        images: [
          { src: `${FILMES}/m-home.jpg`, width: 780, height: 1688, alt: 'Versão para celular: sessão em destaque' },
          { src: `${FILMES}/m-sessao-70.jpg`, width: 780, height: 1688, alt: 'Versão para celular: bloco "Na sala"' },
        ],
        caption: 'No celular: a sessão em destaque e o bloco "Na sala".',
      },
      { type: 'note', text: 'As imagens são capturas do site publicado, feitas em novembro de 2026. A programação que aparece nelas muda a cada sessão.' },
    ],
    links: [
      { text: 'Visitar filmeshdonlinegratis.vercel.app', href: 'https://filmeshdonlinegratis.vercel.app/', external: true },
      { text: 'Ver o projeto', href: '/projetos/filmes-hd-online-gratis' },
    ],
  },
  {
    slug: 'veil-em-desenvolvimento',
    title: 'Veil, em desenvolvimento',
    project: 'veil',
    kind: 'desenvolvimento',
    standfirst: 'Veil é o projeto em desenvolvimento da Olwtelet Productions: um jogo de estratégia para navegador inspirado no xadrez.',
    cover: {
      src: '/projects/veil/veil-apresentacao.jpg',
      width: 2400,
      height: 1350,
      alt: 'Composição tipográfica de apresentação do Veil (não é uma captura do jogo)',
      caption: 'Composição gráfica de apresentação. Não é uma captura do jogo.',
    },
    body: [
      { type: 'paragraph', text: 'Ainda não há versão pública do jogo. As atualizações do Veil entram nesta seção à medida que forem confirmadas.' },
      { type: 'paragraph', text: 'Para conversar sobre o Veil, use o contato da Olwtelet Productions.' },
    ],
    links: [
      { text: 'Ver a apresentação', href: '/projetos/veil' },
      { text: 'Falar sobre o Veil', href: '/contato' },
    ],
  },
];

export function getNewsPost(slug: string): NewsPost | undefined {
  return NEWS_POSTS.find((p) => p.slug === slug);
}
