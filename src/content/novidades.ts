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
/** the launch post keeps the pictures of its own date; an update brings its own folder */
const VEIL = '/projects/veil';
const VEIL_UPDATE = `${VEIL}/2026-12-26`;

/** Newest first: the first post is the lead of the index. */
export const NEWS_POSTS: readonly NewsPost[] = [
  {
    slug: 'veil-novos-personagens',
    title: 'Veil ganha quatro personagens, dois lados e uma dealer',
    project: 'veil',
    kind: 'atualizacao',
    date: '2026-12-26',
    standfirst: 'Três dias depois do lançamento, o jogo de blefe da Olwtelet Productions cresceu. Quem abre a mesa escolhe os personagens que entram, as pessoas podem ter um lado, e há alguém dando as cartas.',
    cover: {
      src: `${VEIL_UPDATE}/capa.jpg`,
      width: 2400,
      height: 1350,
      alt: 'A corte do Veil debruçada sobre quem chega, com uma carta de costas caindo na mesa e a frase "A verdade custa uma carta"',
      caption: 'O desenho da nova página principal do jogo.',
    },
    body: [
      { type: 'heading', text: 'Dez sigilos, cinco por mesa' },
      {
        type: 'paragraph',
        text: 'No Veil, os personagens se chamam sigilos, e cada pessoa declara os que tem ou finge ter. Mecenas, Alquimista, Arlequim e Tribuno se juntam aos seis de antes, e toda mesa continua com cinco. Lâmina, Corsário e Guardiã estão sempre nela. No lugar do Regente pode entrar o Mecenas ou o Alquimista. No do Diplomata, o Inquisidor, o Arlequim ou o Tribuno. Quem abre a mesa escolhe.',
      },
      {
        type: 'paragraph',
        text: 'O Mecenas recebe 3 moedas e entrega 1. O Alquimista recebe tantas moedas quantas já tem, até 5, mas quem descobre o blefe leva todas as dele. O Arlequim mexe na mão de alguém. O Tribuno cobra de cada pessoa uma moeda ou uma carta.',
      },
      { type: 'heading', text: 'Vigília e Conjura' },
      {
        type: 'paragraph',
        text: 'Com as facções ligadas, a mesa tem dois lados, a Vigília e a Conjura. Quem começa escolhe o seu, e os lados se alternam em volta da mesa. Enquanto houver dois, aliado não ataca aliado, mas pode contestar. Pagando, dá para mudar de lado ou mudar o lado de alguém. A vitória continua sendo de uma pessoa só.',
      },
      {
        type: 'figure',
        wide: true,
        image: { src: `${VEIL_UPDATE}/d-mesa-com-faccoes.jpg`, width: 2400, height: 1500, alt: 'Mesa do Veil com facções: Teo declara Cooperação e alega Mecenas, e Iris decide entre Contestar e Permitir', caption: 'Uma mesa com facções, da cadeira de Iris, depois que alguém pagou para mudar o lado dela: três pessoas na Conjura e uma na Vigília.' },
      },
      {
        type: 'paragraph',
        text: 'Tudo isso é opcional na mesa privada, e o convite já mostra o que está valendo antes de a pessoa sentar. O ranqueado passou a usar sempre a mesma mesa: facções, Regente e Inquisidor.',
      },
      { type: 'heading', text: 'Quem dá as cartas' },
      {
        type: 'paragraph',
        text: 'Makicoser é a dealer da partida. Ela embaralha, dá as cartas, recolhe as perdidas e reage às jogadas com gestos. Em um Assassinato, em um blefe descoberto, quando alguém sai e no golpe final, ela e a mesa inteira mudam de luz.',
      },
      {
        type: 'figure',
        image: { src: `${VEIL_UPDATE}/luz-mascara.jpg`, width: 1600, height: 1200, alt: 'Makicoser em prata e violeta, com meia máscara de porcelana rachada no rosto e o céu partido como espelho', caption: 'A Máscara: um blefe acabou de ser descoberto.' },
      },
      {
        type: 'pair',
        images: [
          { src: `${VEIL_UPDATE}/m-convite.jpg`, width: 780, height: 1688, alt: 'Veil no celular: convite para uma mesa com Mecenas no lugar do Regente, Arlequim no lugar do Diplomata e facções' },
          { src: `${VEIL_UPDATE}/m-blefe-descoberto.jpg`, width: 780, height: 1688, alt: 'Veil no celular: "Iris perde uma influência. Blefe descoberto", com a dealer em luz violeta' },
        ],
        caption: 'No celular: o convite, com as expansões da mesa, e um blefe descoberto.',
      },
      { type: 'paragraph', text: 'A página principal do jogo também foi refeita, e a partida tem trilha própria: uma valsa para piano e cordas, que fica mais tensa quando alguém está perto de cair.' },
      { type: 'note', text: 'A capa e a dealer são desenhos do próprio jogo. As telas são da versão publicada em 26 de dezembro de 2026, em partidas de demonstração com jogadores fictícios.' },
    ],
    links: [
      { text: 'Jogar em veilgame.pages.dev', href: 'https://veilgame.pages.dev/', external: true },
      { text: 'Ver o projeto', href: '/projetos/veil' },
    ],
  },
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
      { type: 'heading', text: 'No computador e no celular' },
      {
        type: 'pair',
        images: [
          { src: `${VEIL}/m-contestar.jpg`, width: 780, height: 1688, alt: 'Veil no celular: uma declaração com os botões Contestar e Permitir' },
          { src: `${VEIL}/m-influencia-revelada.jpg`, width: 780, height: 1688, alt: 'Veil no celular: a carta Lâmina cortada ao meio sobre a mesa' },
        ],
        caption: 'No celular: a hora de contestar e a influência perdida por quem blefou.',
      },
      { type: 'paragraph', text: 'O Veil roda no navegador do computador e do celular. Para jogar é preciso entrar com uma conta Google. Nada é cobrado.' },
      { type: 'note', text: 'A capa usa os desenhos do próprio jogo. As telas são da versão publicada em 23 de dezembro de 2026, em partidas de demonstração com jogadores fictícios.' },
    ],
    links: [
      { text: 'Jogar em veilgame.pages.dev', href: 'https://veilgame.pages.dev/', external: true },
      { text: 'Ler sobre a atualização de 26 de dezembro', href: '/novidades/veil-novos-personagens' },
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
