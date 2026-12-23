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
const VEIL = '/projects/veil';

/** Newest first: the first post is the lead of the index. */
export const NEWS_POSTS: readonly NewsPost[] = [
  {
    slug: 'veil-no-ar',
    title: 'Veil está no ar',
    project: 'veil',
    kind: 'lancamento',
    date: '2026-12-23',
    standfirst: 'O segundo projeto publicado da Olwtelet Productions é um jogo de blefe em tempo real para navegador. Você declara a ação de um personagem, e ter a carta é opcional.',
    cover: {
      src: `${VEIL}/veil-capa.jpg`,
      width: 2400,
      height: 1350,
      alt: 'Os seis sigilos do Veil abertos em leque, com uma carta fechada no centro',
    },
    body: [
      { type: 'heading', text: 'Declare, duvide, sobreviva' },
      {
        type: 'paragraph',
        text: 'Cada pessoa começa com duas influências ocultas. No seu turno, escolhe uma ação, e as mais fortes pertencem a personagens: para usar uma delas, basta declarar que tem a carta.',
      },
      {
        type: 'paragraph',
        text: 'Qualquer pessoa pode contestar. Se a declaração era falsa, quem declarou perde uma influência; se era verdadeira, perde quem duvidou. Sem as duas, a pessoa sai da corte. A última na mesa vence.',
      },
      {
        type: 'figure',
        wide: true,
        image: { src: `${VEIL}/quadro-3.jpg`, width: 2280, height: 1530, alt: 'Mesa do Veil: "Você declara Taxas", com Lâmina e Guardiã na mão', caption: 'Um blefe em andamento: a declaração pede o Regente, e na mão estão a Lâmina e a Guardiã.' },
      },
      { type: 'heading', text: 'Uma mesa, um código' },
      {
        type: 'paragraph',
        text: 'A mesa privada é aberta com um código ou um link e recebe de 2 a 6 pessoas no clássico. Há também o duelo com escolha para duas pessoas, mesas de 7 a 10 e uma variante com o Inquisidor no lugar do Diplomata. O ranqueado é de 3 a 6, com relógio rápido.',
      },
      {
        type: 'figure',
        image: { src: `${VEIL}/d-mesa-privada.jpg`, width: 2400, height: 1500, alt: 'Mesa privada do Veil com o código da mesa e quatro pessoas sentadas', caption: 'A mesa privada, antes de a partida começar.' },
      },
      { type: 'heading', text: 'A carta não sai do servidor' },
      {
        type: 'paragraph',
        text: 'Em um jogo de blefe, o segredo é a regra. A identidade das influências fica no servidor até o momento em que a partida manda revelar, e nenhuma outra tela a recebe antes disso.',
      },
      {
        type: 'pair',
        images: [
          { src: `${VEIL}/m-contestar.jpg`, width: 780, height: 1688, alt: 'Veil no celular: uma declaração com os botões Contestar e Permitir' },
          { src: `${VEIL}/m-influencia-revelada.jpg`, width: 780, height: 1688, alt: 'Veil no celular: a carta Lâmina cortada ao meio sobre a mesa' },
        ],
        caption: 'No celular: a hora de contestar e a influência perdida por quem blefou.',
      },
      { type: 'paragraph', text: 'O Veil roda no navegador do computador e do celular. Para jogar é preciso entrar com uma conta Google. Nada é cobrado.' },
      { type: 'note', text: 'A capa usa os desenhos do próprio jogo. As telas são capturas da versão publicada em dezembro de 2026, em partidas de demonstração com jogadores fictícios.' },
    ],
    links: [
      { text: 'Jogar em veilgame.pages.dev', href: 'https://veilgame.pages.dev/', external: true },
      { text: 'Ver o projeto', href: '/projetos/veil' },
    ],
  },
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
];

export function getNewsPost(slug: string): NewsPost | undefined {
  return NEWS_POSTS.find((p) => p.slug === slug);
}
