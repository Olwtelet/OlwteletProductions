// Olwtelet Productions: writes the site's content files (src/content/*.json) from src/content/brand.ts.
//   node scripts/brand/build-content.mjs
// Shapes are the ones the components already read (Prismic-like slices), so the editorial system is unchanged; the
// facts and texts are the owner's (brief of 2026-11-16 and the owner's sites). Re-run after editing brand.ts or the
// texts below. The content these files replaced stays only in the history of the local repository.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { BRAND, PROJECTS, KINDS, CATEGORIES, STATUS_LABEL, TAB_TITLE } from '../../src/content/brand.ts';
// public page URLs (Portuguese since 2026-11-21): the same helpers the site uses, so the content can never disagree
import { ROUTES, aboutSectionPath, projectPath } from '../../src/lib/theme.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'package.json'));
const sharp = require('sharp');
const P = (...p) => path.join(ROOT, ...p);
const out = (f, obj) => {
  fs.writeFileSync(P('src/content', f), JSON.stringify(obj) + '\n');
  console.log('[content]', f, fs.statSync(P('src/content', f)).size, 'bytes');
};
const NOW = '2026-11-16T00:00:00+0000';
/** the day a project's page changed, when it is not NOW */
const UPDATED = { veil: '2026-12-26T00:00:00+0000', 'filmes-hd-online-gratis': '2026-12-23T00:00:00+0000' };
const meta = { generator: 'scripts/brand/build-content.mjs', source: 'src/content/brand.ts', note: 'Olwtelet Productions content (pt-BR).' };

// ------------------------------------------------------------------------------------------------ rich-text helpers
/** paragraphs; `links` = [[substring, href]] turned into hyperlink spans (offsets computed, never hand-written) */
function para(text, links = [], type = 'paragraph') {
  const spans = [];
  for (const [sub, href] of links) {
    const start = text.indexOf(sub);
    if (start < 0) throw new Error(`link text not found: ${sub}`);
    spans.push({ start, end: start + sub.length, type: 'hyperlink', data: { link_type: 'Web', url: href, ...(href.startsWith('http') ? { target: '_blank' } : {}) } });
  }
  return { type, text, spans, direction: 'ltr' };
}
const strongPrefix = (text, prefix, type = 'list-item') => ({ type, text, spans: [{ start: 0, end: prefix.length, type: 'strong' }], direction: 'ltr' });
const img = (url, width, height, alt) => ({ dimensions: { width, height }, alt, copyright: null, url, id: path.basename(url).replace(/\W+/g, '-'), edit: { x: 0, y: 0, zoom: 1, background: 'transparent' } });
const media = (url, width, height) => ({ link_type: 'Media', kind: 'image', id: path.basename(url), url, name: path.basename(url), width: String(width), height: String(height) });
async function dims(publicPath) {
  const m = await sharp(P('public', publicPath)).metadata();
  return [m.width, m.height];
}
async function imgOf(publicPath, alt) {
  const [w, h] = await dims(publicPath);
  return img(publicPath, w, h, alt);
}

// ------------------------------------------------------------------------------------------------ projects
const OWNER_CLIENT = { uid: 'olwtelet', id: 'olwtelet', name: BRAND.name, logo: null, display_order: null, disable_filter: true, hide_from_about_page: true };
const kindRef = (k) => ({ id: `kind-${k}`, type: 'case_study_zone', uid: k, data: { zone_name: KINDS[k] }, link_type: 'Document', isBroken: false });
const catRef = (c) => ({ feature: { id: `cat-${c}`, type: 'case_study_feature', uid: c, data: { feature_name: CATEGORIES[c] }, link_type: 'Document', isBroken: false } });
const ownerRef = { client: { id: 'olwtelet', type: 'client', uid: 'olwtelet', data: { client_name: BRAND.name, client_logo: {} }, link_type: 'Document', isBroken: false } };

const CASE = '/projects/filmes-hd-online-gratis';
const copySlice = (id, label, paragraphs) => ({ variation: 'twoColumnsAuto', version: 'initial', items: [], primary: { label, description: paragraphs.map((t) => para(t)) }, id: `copy_section$${id}`, slice_type: 'copy_section', slice_label: null });

// Filmes HD Online Grátis: the page is built around the site's own opening (redone by the owner on 2026-12-23), its programme
// and its published pages. The texts restate what the site says and shows; the programme is its data (sync-filmes.mjs).
const { sessions: FILMES_SESSIONS } = JSON.parse(fs.readFileSync(P('src/content/filmes-programacao.json'), 'utf8'));
const filmesImage = async (file, alt, tall = null) => {
  const of = async (name) => {
    const url = `${CASE}/${name}.jpg`;
    const [width, height] = await dims(url);
    return { url, width, height };
  };
  return { ...(await of(file)), alt, ...(tall ? { tall: await of(tall) } : {}) };
};
const filmesSlice = (type, primary) => ({ variation: 'default', version: 'initial', items: [], primary, id: `${type}$filmes`, slice_type: type, slice_label: null });

async function filmesData(p) {
  const hero = await filmesImage('abertura', 'Abertura do Filmes HD Online Grátis: o nome do site recortado na parede, em branco, e sete barras coloridas que saem do acento e dobram no chão', 'abertura-celular');
  const channel = async (k, name, text, alt) => ({ name, text, image: await filmesImage(`canal-${k}`, alt, `canal-${k}-celular`) });
  return {
    launch_date: null,
    title: p.title,
    clients: [ownerRef],
    features: p.categories.map(catRef),
    zone: kindRef(p.kind),
    service: null,
    status: p.status,
    status_label: STATUS_LABEL[p.status],
    work_grid: [{ priority: 1, title: p.title, hide_from_work_grid: false }],
    theme: [{ primary_color: p.theme.primaryColor, secondary_color: p.theme.secondaryColor }],
    hero: [
      {
        title_scaling: null,
        media_type: 'image',
        media: media(hero.url, hero.width, hero.height),
        alternate_media: { link_type: 'Any' },
        summary: [para(p.summary)],
        media_overscale: false,
        alt_tag: hero.alt,
        // drawn live by slices/filmes/FilmesOpening.tsx; the image above is what the cards of other pages show
        live: { type: 'filmes_opening', poster: hero },
      },
    ],
    about: [
      {
        description: [
          para('Filmes HD Online Grátis é o primeiro projeto publicado da Olwtelet Productions. O site organiza uma programação de cinema: como ele mesmo descreve, cada sessão é escolhida por quem assistiu ao filme e tem o motivo da escolha registrado.'),
          para('A exibição acontece ao vivo, em uma sala do Discord. O site não hospeda filmes: ele apresenta a programação, os textos e as informações de cada sessão, e leva quem quiser participar até a sala.'),
          para('A abertura foi refeita em dezembro de 2026. Ela é desenhada na hora pela placa de vídeo, com trilha composta para ela, e é a mesma que toca no alto desta página.'),
        ],
      },
    ],
    awards: [],
    live_experience: [{ url: { link_type: 'Web', url: p.url, target: '_blank' }, label: p.urlLabel }],
    slices: [
      filmesSlice('filmes_converge', {
        title: 'Junte as três luzes.',
        description: 'O nome do site é um recorte numa parede preta, com uma lâmpada vermelha, uma verde e uma azul atrás. Leve cada uma até as outras.',
        still: hero,
      }),
      filmesSlice('filmes_chart', {
        title: 'Sete barras, sete sessões.',
        description: 'A abertura termina na carta de barras da televisão. Aqui ela guarda a programação: abra uma barra para ler a crítica da curadoria sobre o filme.',
        site: p.url,
        sessions: FILMES_SESSIONS,
      }),
      filmesSlice('filmes_channels', {
        title: 'Cinco canais.',
        description: 'O site publicado, uma tela por vez. Troque de canal.',
        channels: [
          await channel(1, 'Início', 'A página inicial é a própria programação. A sessão em destaque ocupa a tela com a data, o horário e notas curtas sobre o filme.', 'Página inicial do Filmes HD Online Grátis, com a próxima sessão em destaque'),
          await channel(2, 'Programação', 'Todas as sessões numa fita que se arrasta, das já exibidas às agendadas. Um botão troca o modo de ver.', 'Programação do site em modo de cenas, com os cartazes lado a lado'),
          await channel(3, 'Sessão', 'Cada sessão tem uma página própria, com sinopse, ficha técnica, elenco, galeria e trailer.', 'Topo da página de uma sessão, com imagem do filme, data e título'),
          await channel(4, 'Leituras', 'Notas curtas sobre cenas do filme, uma por cartão, para ler antes ou depois da sessão.', 'Leituras de uma sessão: cartões com notas curtas sobre cenas do filme'),
          await channel(5, 'Na sala', 'O dia, o horário, a sala no Discord e os combinados: chegar alguns minutos antes, manter o microfone mudo e não dar spoiler no chat.', 'Bloco "Na sala", com data, horário, sala no Discord e o botão para entrar'),
        ],
      }),
      filmesSlice('filmes_ticket', {
        description: 'As sessões são ao vivo, no Discord, com todo mundo assistindo junto. O caminho até a sala está no site.',
        site: p.url,
        sessions: FILMES_SESSIONS.map(({ slug, title, short, date, time, end, room }) => ({ slug, title, short, date, time, end, room })),
      }),
      copySlice('imagens', 'Sobre as imagens', [
        'A abertura e a trilha desta página são as do próprio site, executadas aqui. A brincadeira das três luzes foi feita para esta página, com a mesma cena. As telas dos cinco canais são capturas da versão publicada em dezembro de 2026 e mostram cenas dos filmes da programação como parte da interface.',
      ]),
    ],
    meta_title: null,
    meta_description: p.summary,
    meta_image: img('/brand/og-filmes-hd-online-gratis.jpg', 1200, 630, 'Filmes HD Online Grátis: a abertura do site'),
  };
}

// Veil: the texts restate the game's published pages (veilgame.pages.dev, "/" and "/rules", read on 2026-12-26) and what its
// screens show. The characters' powers are the game's rules, word for word where they are short.
const VEIL = '/projects/veil';
/** the pictures of the current version; a new round takes a new folder (build-brand-assets.mjs, VEIL_ROUND) */
const VEIL_NOW = `${VEIL}/2026-12-26`;
// `seat`: the two places of the table that change hands; their holder is the first of its candidates
const VEIL_SIGILS = [
  { id: 'regente', name: 'Regente', the: 'o Regente', seat: 'regente', declares: 'Taxas: recebe 3 moedas', blocks: 'Ajuda Externa' },
  { id: 'mecenas', name: 'Mecenas', the: 'o Mecenas', seat: 'regente', declares: 'Cooperação: recebe 3 moedas e entrega 1', blocks: 'Ajuda Externa' },
  { id: 'alquimista', name: 'Alquimista', the: 'o Alquimista', seat: 'regente', declares: 'Aposta: recebe quantas moedas já tem, até 5', blocks: 'Ajuda Externa' },
  { id: 'lamina', name: 'Lâmina', the: 'a Lâmina', declares: 'Assassinar: paga 3 moedas, e alguém perde uma influência', blocks: null },
  { id: 'corsario', name: 'Corsário', the: 'o Corsário', declares: 'Extorquir: toma até 2 moedas', blocks: 'Extorsão' },
  { id: 'guardia', name: 'Guardiã', the: 'a Guardiã', declares: null, blocks: 'Assassinato' },
  { id: 'diplomata', name: 'Diplomata', the: 'o Diplomata', seat: 'diplomata', declares: 'Trocar: compra 2 cartas e devolve 2', blocks: 'Extorsão' },
  { id: 'inquisidor', name: 'Inquisidor', the: 'o Inquisidor', seat: 'diplomata', declares: 'Trocar 1 carta ou Investigar', blocks: 'Extorsão' },
  { id: 'arlequim', name: 'Arlequim', the: 'o Arlequim', seat: 'diplomata', declares: 'Desordem: mexe na mão de alguém', blocks: 'Extorsão e Desordem' },
  { id: 'tribuno', name: 'Tribuno', the: 'o Tribuno', seat: 'diplomata', declares: 'Compartilhamento: moeda ou carta de cada um', blocks: 'Extorsão' },
];
const veilImage = async (file, alt) => {
  const url = `${VEIL_NOW}/${file}.jpg`;
  const [width, height] = await dims(url);
  return { url, width, height, alt };
};
const veilSlice = (type, primary) => ({ variation: 'default', version: 'initial', items: [], primary, id: `${type}$veil`, slice_type: type, slice_label: null });

async function veilData(p) {
  const hero = `${VEIL_NOW}/capa.jpg`;
  const [w, h] = await dims(hero);
  return {
    launch_date: null,
    title: p.title,
    clients: [ownerRef],
    features: p.categories.map(catRef),
    zone: kindRef(p.kind),
    service: null,
    status: p.status,
    status_label: STATUS_LABEL[p.status],
    work_grid: [{ priority: 2, title: p.title, hide_from_work_grid: false }],
    theme: [{ primary_color: p.theme.primaryColor, secondary_color: p.theme.secondaryColor }],
    hero: [
      {
        title_scaling: null,
        media_type: 'image',
        media: media(hero, w, h),
        alternate_media: { link_type: 'Any' },
        summary: [para(p.summary)],
        media_overscale: false,
        alt_tag: 'A corte do Veil debruçada sobre quem chega, contra a luz: um chapéu com lenço, um capuz vermelho, uma cartola e uma meia máscara. Uma carta de costas cai na mesa, sobre a frase "A verdade custa uma carta"',
      },
    ],
    about: [
      {
        description: [
          para('Veil é um jogo de blefe em tempo real da Olwtelet Productions, jogado no navegador, de 2 a 10 pessoas. Cada pessoa começa com duas influências ocultas. No seu turno, escolhe uma ação, e as mais fortes pertencem a personagens: para usar uma delas, basta declarar que tem a carta.'),
          para('Qualquer pessoa pode contestar. Se a declaração era falsa, quem declarou perde uma influência. Se era verdadeira, perde quem duvidou. Sem as duas influências, a pessoa sai da corte, e a última na mesa vence.'),
          para('A mecânica segue a tradição dos jogos de mesa de blefe com papéis ocultos. A corte é do Veil: dez personagens desenhados como quadrinho impresso, com tinta chapada, contorno grosso, retícula e dois cortes no lugar dos olhos.'),
        ],
      },
    ],
    awards: [],
    live_experience: [{ url: { link_type: 'Web', url: p.url, target: '_blank' }, label: p.urlLabel, verb: 'JOGAR' }],
    slices: [
      veilSlice('veil_doubt', {
        title: 'Duvide desta página.',
        description: 'Ela tem duas cartas fechadas e acaba de declarar uma ação. Como no Veil, não precisa ter a carta para isso. A cada rodada, muda quem está no baralho.',
        sigils: VEIL_SIGILS.map(({ id, name, the, seat }) => ({ id, name, the, seat })),
        // the first one opens the page
        claims: [
          { sigil: 'regente', action: 'Taxas', effect: 'Se ninguém contestar, ela recebe 3 moedas.', passed: 'A página recebe 3 moedas.' },
          { sigil: 'mecenas', action: 'Cooperação', effect: 'Se ninguém contestar, ela recebe 3 moedas e entrega 1 a você.', passed: 'A página recebe 3 moedas, e 1 delas é sua.' },
          { sigil: 'alquimista', action: 'Aposta', effect: 'Se ninguém contestar, ela recebe tantas moedas quantas já tem, até 5. Se for blefe, quem contestou leva todas as dela.', passed: 'O Tesouro paga a Aposta da página.', caught: 'As moedas dela são suas.' },
          { sigil: 'corsario', action: 'Extorquir', effect: 'Se ninguém contestar nem bloquear, ela toma até 2 moedas suas.', passed: 'Sem bloqueio, a página toma até 2 moedas suas.' },
          { sigil: 'diplomata', action: 'Trocar', effect: 'Se ninguém contestar, ela compra 2 cartas do baralho e devolve 2.', passed: 'A página troca de cartas com o baralho.' },
          { sigil: 'inquisidor', action: 'Investigar', effect: 'Se ninguém contestar, você mostra uma carta só a ela, e ela decide se você a troca.', passed: 'A página vê uma carta sua.' },
          { sigil: 'arlequim', action: 'Desordem', effect: 'Se ninguém contestar nem bloquear, ela olha uma carta do baralho e uma sua, sorteada, e pode ficar com uma das duas.', passed: 'Sem bloqueio, a página mexe na sua mão.' },
          { sigil: 'tribuno', action: 'Compartilhamento', effect: 'Se ninguém contestar, cada pessoa entrega a ela 1 moeda ou 1 carta.', passed: 'Você entrega 1 moeda ou 1 carta à página.' },
        ],
      }),
      veilSlice('veil_comic', {
        title: 'A mesma frase, duas vezes.',
        description: 'Quatro quadros de uma partida, vistos da cadeira de Iris. O que a mesa ouve é igual nas duas declarações. O que muda está na mão.',
        panels: [
          { image: await veilImage('quadro-1', 'Mesa do Veil: "Você declara Taxas", com as cartas Lâmina e Regente na mão de Iris. Atrás da folha, a dealer faz girar três moedas sobre a palma'), lead: 'Iris tem o Regente.', text: 'Declara Taxas, e é verdade: a carta está na mão, ao lado da Lâmina.' },
          { image: await veilImage('quadro-2', 'Mesa do Veil: "Corvo perde uma influência", com o Regente de Iris à mostra. A cena escureceu, e a dealer fechou a mão'), lead: 'Corvo contesta e erra.', text: 'Perde uma influência. O Regente mostrado volta ao baralho, e a Guardiã entra no lugar dele.' },
          { image: await veilImage('quadro-3', 'Mesa do Veil: "Você declara Taxas" outra vez, com Lâmina e Guardiã na mão de Iris. A dealer faz o mesmo gesto'), lead: 'Na vez seguinte, Iris repete.', text: 'Declara Taxas de novo, com as mesmas palavras. O Regente já não está na mão.' },
          { image: await veilImage('quadro-4', 'Mesa do Veil: "Você perde uma influência. Blefe descoberto", com a escolha entre revelar Lâmina ou Guardiã. A mesa ficou violeta, e a dealer tem meia máscara no rosto'), lead: 'Corvo contesta outra vez.', text: 'Blefe descoberto, e a mesa inteira muda de luz. Agora é Iris quem escolhe a influência que vai perder.' },
        ],
      }),
      veilSlice('veil_dealer', {
        title: 'Ela dá as cartas.',
        description: 'Makicoser é a dealer da partida. Embaralha, dá as cartas, recolhe as perdidas e reage às jogadas com gestos. Em quatro momentos, vira outra.',
        alt: 'Makicoser, a dealer do Veil, de coroa de hastes douradas e cabelo branco, cortada em cinco faixas inclinadas. Cada faixa a mostra em uma luz: a tarde, o Algoz, a Máscara, o Luto e a Aurora',
        rest: { name: 'Cinco luzes, a mesma pessoa.', text: 'Escolha uma. Ela não fala e nunca conta o que a mesa não mostra: diante de quem não foi contestado, faz o mesmo gesto para a verdade e para o blefe.' },
        lights: [
          { id: 'dia', name: 'A tarde', image: await veilImage('luz-dia', ''), alt: 'Makicoser de coroa dourada e cabelo branco, diante do mar ao entardecer', text: 'É como ela passa a partida. Olha para quem tem a decisão e, quando a mesa demora, solta uma agulha da coroa e a faz girar sobre a palma.' },
          { id: 'algoz', name: 'O Algoz', image: await veilImage('luz-algoz', ''), alt: 'Makicoser com uma lança na mão, o rosto na sombra da coroa e o céu em brasa', text: 'Alguém declarou um Assassinato. O céu queima, uma lança aparece na mão dela, e ela encara a mesa sem piscar até a jogada se resolver.' },
          { id: 'mascara', name: 'A Máscara', image: await veilImage('luz-mascara', ''), alt: 'Makicoser em prata e violeta, com meia máscara de porcelana rachada e o céu partido como espelho', text: 'Um blefe foi descoberto. A mentira aparece no rosto dela em porcelana, sorri para a mesa, racha e estilhaça.' },
          { id: 'luto', name: 'O Luto', image: await veilImage('luz-luto', ''), alt: 'Makicoser de véu de renda e manto de penas pretas, diante de um eclipse', text: 'Alguém saiu da corte. O sol se eclipsa, o véu desce, e a carta que caiu vira uma chama que ela apaga entre dois dedos.' },
          { id: 'aurora', name: 'A Aurora', image: await veilImage('luz-aurora', ''), alt: 'Makicoser com asas feitas das lâminas da coroa, em luz dourada', text: 'É o golpe final. As lâminas da coroa se abrem em asas, e a mão dela desce e parte a tela ao meio.' },
        ],
      }),
      veilSlice('veil_table', {
        title: 'Monte a mesa.',
        description: 'Os personagens do Veil são os sigilos. São dez, e cada um dá uma ação, um bloqueio ou os dois. Toda mesa usa cinco: Lâmina, Corsário e Guardiã estão sempre nela, as outras duas vagas podem mudar de dono, e a mesa pode ter dois lados.',
        sigils: VEIL_SIGILS.map(({ id, name, seat, declares, blocks }) => ({ id, name, seat, declares, blocks })),
        start: { regente: 'mecenas', diplomata: 'arlequim', factions: true },
        // MODULOS_DA_CLASSIFICADA in the game's contract
        ranked: { regente: 'regente', diplomata: 'inquisidor', factions: true },
        factions: {
          title: 'Facções',
          names: ['Vigília', 'Conjura'],
          on: 'Quem começa escolhe a Vigília ou a Conjura, e os lados se alternam em volta da mesa. Enquanto houver dois lados, aliado não ataca aliado, mas pode contestar. Pagando, dá para mudar de lado ou mudar o lado de alguém. Vence uma pessoa só.',
          off: 'Sem facções, é cada um por si.',
        },
      }),
      veilSlice('veil_chair', {
        title: 'A mesa inteira no celular.',
        paragraphs: ['Cada pessoa vê a partida da própria cadeira. Aqui, a segunda declaração de Iris na tela de Corvo, antes e depois da dúvida.', 'Para jogar é preciso entrar com uma conta Google. Nada é cobrado.'],
        tables: [
          { name: 'Mesa privada', text: 'De 2 a 10 pessoas, com um código ou um link. O convite já mostra as expansões da mesa.' },
          { name: 'Duelo', text: 'Duas pessoas, e cada uma escolhe em segredo a primeira influência.' },
          { name: 'Ranqueado', text: 'De 3 a 6 pessoas, com relógio rápido, facções e o Inquisidor no lugar do Diplomata.' },
        ],
        phones: [
          { image: await veilImage('m-contestar', 'Veil no celular: Iris declara Taxas, com os botões Contestar e Permitir'), caption: 'Corvo decide se acredita.' },
          { image: await veilImage('m-blefe-descoberto', 'Veil no celular: "Iris perde uma influência. Blefe descoberto", com a dealer em luz violeta e meia máscara'), caption: 'Contestou, e era blefe.' },
        ],
      }),
      veilSlice('veil_end', {
        title: 'A corte está aberta.',
        description: 'Toda partida termina com uma pessoa só na mesa. O Veil pode ser jogado agora, no computador ou no celular.',
        links: [
          { text: 'Jogar Veil', href: p.url },
          { text: 'Ler as regras', href: `${p.url}rules` },
        ],
        screens: [
          await veilImage('d-vitoria', 'Fim de partida no computador de Iris: "Vitória. Resta apenas você. A corte é sua", com a dealer de asas douradas atrás do cartaz'),
          await veilImage('m-derrota', 'O mesmo fim de partida no celular de Corvo: "Derrota. Iris venceu", com a dealer de olhos fechados'),
        ],
      }),
      copySlice('imagens', 'Sobre as imagens', [
        'A capa, as cartas e a dealer desta página são desenhos do próprio jogo. As telas são da versão publicada em 26 de dezembro de 2026, em partidas de demonstração com jogadores fictícios.',
      ]),
    ],
    meta_title: null,
    meta_description: p.summary,
    meta_image: img('/brand/og-veil-corte.jpg', 1200, 630, 'Veil: a verdade custa uma carta'),
  };
}

async function buildProjects() {
  const projects = [];
  let i = 0;
  for (const p of PROJECTS) {
    const data = p.uid === 'veil' ? await veilData(p) : await filmesData(p);
    projects.push({
      uid: p.uid,
      id: p.id,
      type: 'project',
      route: projectPath(p.uid),
      url: projectPath(p.uid),
      inSitemap: true,
      cmsOrderIndex: i++,
      first_publication_date: NOW,
      last_publication_date: UPDATED[p.uid] ?? NOW,
      tags: [],
      lang: 'pt-br',
      alternate_languages: [],
      title: p.title,
      launch_date: null,
      status: p.status,
      clients: [OWNER_CLIENT],
      features: p.categories.map((c) => ({ uid: c, id: `cat-${c}`, feature_name: CATEGORIES[c] })),
      zone: { uid: p.kind, id: `kind-${p.kind}`, zone_name: KINDS[p.kind] },
      service: null,
      workGrid: { priority: i, hide_from_work_grid: false, title: p.title, mediatype: 'image', media_url: null, cell_blur: { link_type: 'Media' }, entries: 1 },
      theme: { ...p.theme, pageThemesEntry: p.theme, pageThemesMatchesField: true, effective: p.theme, effectiveSource: 'src/content/brand.ts' },
      slicesSummary: data.slices.map((s) => s.slice_type),
      meta: { meta_title: data.meta_title, meta_description: data.meta_description, meta_image: data.meta_image },
      seo: null,
      relatedProjects: [],
      grid: { inBlueprint: true, blueprintIndex: i - 1, atlas: null, listYear: null, listIndexInYear: null },
      data,
    });
  }
  out('projects.json', { $meta: { ...meta, count: projects.length }, projects });
}

// ------------------------------------------------------------------------------------------------ seo records
// `title` is the tab title, TAB_TITLE on every page (src/lib/seo.ts applies the same constant); the first argument is
// the page's sharing title (Open Graph, Twitter), which stays per page.
const seo = (shareTitle, description, canonical, image = BRAND.assets.ogImage, robots = null, shareDescription = description) => ({
  title: TAB_TITLE,
  description,
  canonical,
  robots,
  googlebot: null,
  og: { title: shareTitle, description: shareDescription, site_name: BRAND.name, image },
  twitter: { card: 'summary_large_image', title: shareTitle, description: shareDescription, image },
  icons: [],
  otherMeta: [],
  headRobots: robots,
});
/** sharing title of a page: "Página · Olwtelet Productions" */
const T = (s) => `${s} · ${BRAND.name}`;

// ------------------------------------------------------------------------------------------------ home
function buildHome() {
  out('home.json', {
    route: '/',
    $meta: meta,
    seo: seo(BRAND.share.title, BRAND.description, '/', BRAND.assets.ogImage, null, BRAND.share.description),
    document: { data: {} },
    screenReaderText: {
      h1: [`${BRAND.name}: software, jogos e experiências digitais.`],
      p: [
        `Espaço de criação independente de ${BRAND.creator.name} (${BRAND.creator.pseudonym}), em ${BRAND.location.city}.`,
        'Projetos publicados: Filmes HD Online Grátis, curadoria cinematográfica com sessões ao vivo no Discord, e Veil, jogo de blefe em tempo real para navegador.',
      ],
    },
    workGridConfig: {},
    gridContent: { count: PROJECTS.length, order: PROJECTS.map((p) => p.uid), docs: [] },
    gridTiles: {},
    listView: {},
    filters: {},
  });
}

// ------------------------------------------------------------------------------------------------ about
let sectionN = 0;
const cols = (subText, description, { pageTitle = false, cta = null, id } = {}) => ({
  variation: 'default',
  version: 'initial',
  items: [],
  primary: {
    about_section_id: `section-${++sectionN}`,
    page_title: pageTitle,
    include_section_line_above: true,
    sub_text: subText,
    intro_inline_svg: {},
    description,
    cta_link: cta ? { link_type: 'Web', url: cta.href, text: cta.text } : { link_type: 'Any' },
    image: {},
    video: { link_type: 'Any' },
    video_blending: false,
  },
  id: `about_columns$${id}`,
  slice_type: 'about_columns',
  slice_label: null,
});
const row = (id, number, title, description, { link = null, image = {} } = {}) => ({
  variation: 'aboutColumns4ColumnZone',
  version: 'initial',
  items: [],
  primary: {
    about_section_id: null,
    linked_zone: { link_type: 'Document' },
    row_number: number,
    row_icon: null,
    zone_title: title,
    zone_description: description,
    zone_link_text: link ? link.text : null,
    cta_href: link ? link.href : null,
    list_items: [],
    list_image: image,
    list_video: { link_type: 'Any' },
    list_video_blending: false,
  },
  id: `about_columns$${id}`,
  slice_type: 'about_columns',
  slice_label: null,
});
const carousel = (id, items) => ({ variation: 'default', version: 'initial', items: items.map((image) => ({ image, video_url: null })), primary: { about_section_id: `section-${++sectionN}` }, id: `about_scrolling_carousel$${id}`, slice_type: 'about_scrolling_carousel', slice_label: null });
// Processo steps (src/components/about/ProcessSteps.tsx): a lead and the steps, each with a diagram of its own
// (src/components/about/ProcessDiagrams.tsx) and three labels taken word for word from its text.
// A one-letter word ("a", "e", "o", "é") is kept with the next one (no-break space), so a line of a step's text never
// ends on it ("…promissora, a / ideia…"). Step texts only: the lead is split word by word for its reveal (SplitType turns
// a no-break space into a plain one during the animation, and the lines would change when it ends); its measure
// (processSteps.module.css, .Lead) keeps its lines off one-letter words instead.
const keepShortWords = (text) => text.replace(/(^|\s)([aeoéAEOÉ]) /g, '$1$2\u00A0');
const processSteps = (id, subText, lead, steps) => ({
  variation: 'default',
  version: 'initial',
  items: steps.map(([step_number, title, description, diagram, labels]) => ({ step_number, title, description: keepShortWords(description), diagram, labels })),
  primary: { about_section_id: `section-${++sectionN}`, sub_text: subText, description: lead },
  id: `about_process_steps$${id}`,
  slice_type: 'about_process_steps',
  slice_label: null,
});

// short name: the department list of the particle panel is set in a large size and clips long names
const DEPARTMENT = { id: 'olwtelet-productions', uid: 'olwtelet-productions', type: 'department', data: { department_name: BRAND.shortName } };
const CREATOR = {
  id: 'isaac-rodrigues',
  uid: 'isaac-rodrigues',
  type: 'employee',
  data: {
    employee_name: `${BRAND.creator.name} (${BRAND.creator.pseudonym})`,
    department: { id: DEPARTMENT.id, type: 'department', uid: DEPARTMENT.uid, link_type: 'Document', isBroken: false },
    job_title: `${BRAND.creator.shortRole} · ${BRAND.creator.role}`,
    // the particle canvas shows the Olwtelet mark (no portrait: none was provided)
    depth_map_image_link: { link_type: 'Web', url: '/assets/about/team/olwtelet-depth-256.webp' },
    texture_image_link: { link_type: 'Web', url: '/assets/about/team/olwtelet-colour-256.webp' },
    particle_params: [{ face_scale_z: 1.0, offset_z: -0.2, face_size: 0.9 }],
  },
};

async function buildAbout() {
  const studioCarousel = [
    await imgOf(`${CASE}/luzes.jpg`, 'Filmes HD Online Grátis: as três luzes da abertura, separadas, na página do projeto'),
    await imgOf(`${CASE}/d-sessao-18.jpg`, 'Filmes HD Online Grátis: ficha técnica'),
    await imgOf(`${VEIL_NOW}/capa.jpg`, 'Veil: a corte debruçada sobre quem chega'),
    await imgOf(`${CASE}/d-programacao.jpg`, 'Filmes HD Online Grátis: programação'),
    await imgOf(`${VEIL_NOW}/d-vitoria.jpg`, 'Veil: fim de partida'),
    await imgOf(`${CASE}/d-sobre.jpg`, 'Filmes HD Online Grátis: página Sobre'),
  ];
  sectionN = 0;
  const studio = [
    cols('Estúdio', 'SOFTWARE, JOGOS E EXPERIÊNCIAS DIGITAIS.', { pageTitle: true, id: 'studio-title' }),
    carousel('studio', studioCarousel),
    cols('Sobre', `A ${BRAND.name} é o espaço de criação independente de ${BRAND.creator.name}. A partir de ${BRAND.location.city}, reúne projetos próprios de software, jogos e aplicações web, com atenção à arquitetura, à interface e ao comportamento de cada experiência.`, { id: 'studio-sobre' }),
    cols('Projetos', 'O primeiro projeto publicado foi Filmes HD Online Grátis, uma curadoria cinematográfica com programação de sessões ao vivo no Discord. O segundo é Veil, um jogo de blefe em tempo real para navegador. A proposta é construir um catálogo autoral, projeto por projeto.', { id: 'studio-projetos' }),
    row('studio-filmes', '01', 'Filmes HD Online Grátis', 'Publicado.\n\nCuradoria cinematográfica independente com programação, textos sobre os filmes e sessões ao vivo no Discord.', {
      link: { text: 'Ver o projeto', href: projectPath('filmes-hd-online-gratis') },
      image: await imgOf(`${CASE}/abertura.jpg`, 'Filmes HD Online Grátis'),
    }),
    row('studio-veil', '02', 'Veil', 'Publicado.\n\nJogo de blefe em tempo real para navegador. Cada pessoa tem duas influências ocultas, e declarar uma carta não exige tê-la.', {
      link: { text: 'Ver o projeto', href: projectPath('veil') },
      image: await imgOf(`${VEIL_NOW}/capa.jpg`, 'Veil'),
    }),
    cols('Criador', `Por trás da ${BRAND.name} está ${BRAND.creator.name}, desenvolvedor de software em ${BRAND.location.city} que assina como ${BRAND.creator.pseudonym}. Estuda ${BRAND.creator.studies} e trabalha com ${BRAND.creator.work}, com interesse em ${BRAND.creator.interests[0]}, ${BRAND.creator.interests[1]} e ${BRAND.creator.interests[2]}.`, { id: 'studio-criador' }),
    { variation: 'default', version: 'initial', items: [], primary: { departments: [{ department: { id: DEPARTMENT.id, type: 'department', uid: DEPARTMENT.uid, link_type: 'Document', isBroken: false } }] }, id: 'team_section$olwtelet', slice_type: 'team_section', slice_label: null },
    row('studio-base', null, BRAND.location.label, null),
    {
      variation: 'default',
      version: 'initial',
      items: [],
      primary: {
        office: [
          {
            name: BRAND.name,
            logo: img(BRAND.assets.markWhiteSvg, 782, 978, BRAND.name),
            address: [para(`${BRAND.location.city}, ${BRAND.location.region}\n${BRAND.location.country}`)],
            contact: [
              para(`${BRAND.contact.email.toUpperCase()}\nGITHUB.COM/OLWTELET\nLINKEDIN.COM/IN/OLWTELET\nOLWTELET.VERCEL.APP`, [
                [BRAND.contact.email.toUpperCase(), `mailto:${BRAND.contact.email}`],
                ['GITHUB.COM/OLWTELET', BRAND.links.github.href],
                ['LINKEDIN.COM/IN/OLWTELET', BRAND.links.linkedin.href],
                ['OLWTELET.VERCEL.APP', BRAND.links.site.href],
              ]),
            ],
            image: {},
          },
        ],
      },
      id: 'about_where_we_are$olwtelet',
      slice_type: 'about_where_we_are',
      slice_label: null,
    },
    cols('Contato', `Para conversar sobre um projeto, uma parceria ou o Veil, escreva para ${BRAND.contact.email}.`, { cta: { text: 'Vamos conversar', href: ROUTES.contact }, id: 'studio-contato' }),
  ];

  sectionN = 0;
  const processCarousel = [
    await imgOf(`${CASE}/d-sessao.jpg`, 'Filmes HD Online Grátis: página de sessão'),
    await imgOf(`${CASE}/d-sessao-70.jpg`, 'Filmes HD Online Grátis: bloco "Na sala"'),
    await imgOf(`${VEIL_NOW}/quadro-1.jpg`, 'Veil: uma declaração na mesa'),
    await imgOf(`${CASE}/d-sessao-86.jpg`, 'Filmes HD Online Grátis: rodapé com RSS'),
    await imgOf(`${CASE}/d-home.jpg`, 'Filmes HD Online Grátis: página inicial'),
  ];
  // The owner's process (round of 2026-11-18): projects are born from an epiphany; when it proves promising, the idea
  // goes into analysis and development. The lead is the owner's sentence; the steps follow it, one per moment it
  // names (epiphany, analysis, development), and the step texts only restate it, with the kinds of project the Estúdio
  // page already names (software, games, web applications). Labels are words of each text; no team, results, clients
  // or methodology claimed.
  const PROCESS_LEAD = `Os projetos da ${BRAND.name} nascem de uma epifania. Quando ela se mostra promissora, a ideia entra em análise e desenvolvimento.`;
  const process = [
    cols('Processo', 'DA EPIFANIA AO PROJETO.', { pageTitle: true, id: 'process-title' }),
    carousel('process', processCarousel),
    processSteps('process', 'Etapas', PROCESS_LEAD, [
      ['01', 'Epifania', 'Todo projeto começa com uma epifania, uma ideia que surge de repente. Nem toda epifania vira projeto.', 'epifania', ['Ideia', 'Epifania', 'Projeto']],
      ['02', 'Análise', 'Quando a epifania se mostra promissora, a ideia entra em análise antes de seguir para o desenvolvimento.', 'analise', ['Epifania', 'Promissora', 'Análise']],
      ['03', 'Desenvolvimento', 'Depois da análise, a ideia é desenvolvida e se torna software, jogo ou aplicação web.', 'desenvolvimento', ['Software', 'Jogo', 'Web']],
    ]),
    cols('Contato', `Para conversar sobre um projeto, uma parceria ou o Veil, escreva para ${BRAND.contact.email}.`, { cta: { text: 'Vamos conversar', href: ROUTES.contact }, id: 'process-contato' }),
  ];
  const record = (route, uid, slices, title, description) => ({
    route,
    kind: 'about',
    inSitemap: true,
    httpStatus: 200,
    seo: seo(T(title), description, route),
    rscDocument: { customType: 'about', uid, slices, slicesSummary: slices.map((s) => s.slice_type), context: { additionalPageData: [] }, derived: {} },
    cmsDocument: null,
    sections: [],
    components: [],
  });
  return [
    record(aboutSectionPath('studio'), 'studio', studio, 'Estúdio', `${BRAND.name}: espaço de criação independente de ${BRAND.creator.name}, em ${BRAND.location.city}. Projetos próprios de software, jogos e aplicações web.`),
    record(aboutSectionPath('process'), 'process', process, 'Processo', PROCESS_LEAD),
  ];
}

// ------------------------------------------------------------------------------------------------ contact
function buildContact() {
  const data = {
    step_1_title: 'Olá! Que bom ter você por aqui.',
    step_1_project_enquiry_eyebrow: 'Projetos e parcerias',
    step_1_project_enquiry_description: 'Quero conversar sobre um projeto ou uma parceria.',
    step_1_project_bg_video: null,
    step_1_project_bg_image: '/brand/footer-mark-porcelain.png',
    step_1_veil_enquiry_eyebrow: 'Veil',
    step_1_veil_enquiry_description: 'Quero falar sobre o Veil.',
    step_1_veil_bg_video: null,
    step_1_veil_bg_image: `${VEIL_NOW}/capa.jpg`,
    step_1_veil_href: `mailto:${BRAND.contact.email}?subject=Veil`,
    step_1_partnerships_enquiry_eyebrow: 'Outros assuntos',
    step_1_partnerships_enquiry_desc: 'Só quero dizer olá.',
    step_1_partnerships_email: BRAND.contact.email,
    step_1_partnerships_whatsapp: null,
    step_1_partnerships_linkedin: BRAND.links.linkedin.href,
    step_1_partnerships_bg_video: null,
    step_2_title: 'Conte um pouco sobre a sua ideia.',
    step_2_slider_title: 'Em que ponto está a conversa?',
    step_2_slider: [{ slider_option: 'Quero apenas conversar.' }, { slider_option: 'Tenho algumas ideias.' }, { slider_option: 'Tenho algo bem definido.' }],
    step_2_full_name_placeholder: 'Nome completo*',
    step_2_email_placeholder: 'E-mail*',
    step_2_company_placeholder: 'Empresa ou projeto',
    step_2_send_note_placeholder: 'Escreva uma mensagem.',
    step_2_input_5_placeholder_1: 'Escreva uma mensagem.',
    step_2_input_5_placeholder_2: 'Conte as ideias, mesmo que ainda estejam soltas.',
    step_2_input_5_placeholder_3: 'Descreva o que você tem em mente, com o detalhe que quiser.',
    step_2_input_6_placeholder_1: 'Se quiser, anexe um arquivo de referência (PDF, DOC ou DOCX).',
    step_2_input_6_placeholder_2: 'Se quiser, anexe um arquivo de referência (PDF, DOC ou DOCX).',
    step_2_help_message_placeholder: 'Sobre o que você quer conversar?',
    step_2_callouts_placeholder: null,
    step_2_upload_label: 'Se quiser, anexe um arquivo de referência (PDF, DOC ou DOCX).',
    step_2_selection_label: 'Se fizer sentido, escolha os assuntos da conversa.',
    step_2_selection_options: ['Projeto web', 'Jogo', 'Software', 'Parceria', 'Veil', 'Filmes HD Online Grátis', 'Outro assunto'].map((s) => ({ selection_option: s })),
    step_3_success_message: [{ type: 'heading1', text: 'Mensagem enviada.\nObrigado pelo contato.', spans: [{ start: 0, end: 17, type: 'strong' }], direction: 'ltr' }],
    step_3_next_steps: [
      { message: 'Sua mensagem foi enviada.' },
      { message: 'Se houver retorno, ele será feito pelo e-mail que você informou.' },
      { message: `Se precisar complementar alguma informação, escreva para ${BRAND.contact.email}.` },
    ],
  };
  const doc = { id: 'contato', uid: 'contato', url: ROUTES.contact, type: 'lets_talk', tags: [], lang: 'pt-br', data };
  return {
    route: ROUTES.contact,
    kind: 'contact',
    inSitemap: true,
    httpStatus: 200,
    seo: seo(T('Contato'), `Fale com a ${BRAND.name}: projetos e parcerias, o Veil ou outros assuntos.`, ROUTES.contact),
    rscDocument: { doc },
    cmsDocument: { doc },
    sections: [],
    components: [],
  };
}

// ------------------------------------------------------------------------------------------------ privacy policy
function legalSection(variation, content) {
  return { slice_type: 'copy_section', variation, text: '', components: [{ name: `copy_section ${variation}`, props: { content } }] };
}
function buildPrivacy() {
  const email = BRAND.contact.email;
  const sections = [
    legalSection('title', { label: 'SOBRE', title: 'Política de privacidade' }),
    legalSection('default', {
      label: 'QUEM É RESPONSÁVEL',
      description: [
        para(`Este site apresenta a ${BRAND.name}, espaço de criação independente de ${BRAND.creator.name} (${BRAND.creator.pseudonym}), em ${BRAND.location.label}. Para qualquer assunto sobre privacidade e dados pessoais, escreva para ${email}.`, [[email, `mailto:${email}`]]),
      ],
    }),
    legalSection('default', {
      label: 'DADOS QUE VOCÊ ENVIA',
      description: [
        para('O formulário de contato pede nome e e-mail e aceita, se você quiser, empresa ou projeto, uma mensagem, o ponto em que está a conversa, assuntos de interesse e um arquivo (PDF, DOC ou DOCX, até 2 MB). Junto com o formulário segue a lista das páginas de projeto que você abriu nesta visita.'),
        para(`O envio passa por um serviço de integração configurado pela ${BRAND.name}, que entrega a mensagem para resposta. Esses dados servem apenas para responder ao seu contato, não são usados para publicidade e ficam guardados só pelo tempo necessário para isso. Quando o envio não está disponível, o site avisa e indica o e-mail.`),
      ],
    }),
    legalSection('default', {
      label: 'ARMAZENAMENTO NO NAVEGADOR',
      description: [
        para('O site guarda no seu navegador apenas:'),
        strongPrefix('Páginas de projeto visitadas: registradas no armazenamento da sessão (sessionStorage) e apagadas quando a aba é fechada.', 'Páginas de projeto visitadas:'),
        strongPrefix('Escolha sobre cookies de análise: guardada no armazenamento local (localStorage), apenas quando a análise de tráfego está ativa.', 'Escolha sobre cookies de análise:'),
        strongPrefix('Som: o site não guarda preferência de som. Uma escolha salva por uma versão anterior do site no armazenamento local (localStorage) é apagada na visita seguinte.', 'Som:'),
      ],
    }),
    legalSection('default', {
      label: 'FONTES',
      description: [para('Parte das fontes de texto do site é carregada do serviço Adobe Fonts, que recebe dados técnicos da visita, como endereço IP e navegador.')],
    }),
    legalSection('default', {
      label: 'ANÁLISE DE TRÁFEGO',
      description: [
        para('Ferramentas de análise (Google Analytics) só são carregadas quando estão configuradas no site. Nesse caso, a ferramenta começa com o armazenamento de análise e de publicidade desativado, um aviso pede o seu consentimento e cookies de análise só são gravados se você aceitar. Sem configuração, nenhuma ferramenta de análise é carregada e o aviso não aparece.'),
      ],
    }),
    legalSection('twoColumnsManual', {
      label: 'SUA ESCOLHA',
      columns: [
        {
          left_column: [para('Quando a análise de tráfego está ativa, você pode mudar ou retirar a sua escolha sobre cookies de análise a qualquer momento.')],
          right_column: [para('As opções aparecem aqui quando a análise está ativa.')],
        },
      ],
      cta: { type: 'consent' },
    }),
    legalSection('default', {
      label: 'HOSPEDAGEM',
      description: [para('Como qualquer site, este é servido por um provedor de hospedagem, que pode registrar dados técnicos de acesso, como endereço IP e navegador, para operar e proteger o serviço.')],
    }),
    legalSection('default', {
      label: 'SEUS DIREITOS',
      description: [
        para(`Pela Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você pode pedir confirmação do tratamento, acesso, correção ou exclusão dos seus dados pessoais e retirar um consentimento dado. Basta escrever para ${email}.`, [[email, `mailto:${email}`]]),
      ],
    }),
    legalSection('default', {
      label: 'ATUALIZAÇÕES',
      description: [para('Esta política acompanha o site e pode mudar quando ele mudar. A versão em vigor é sempre a publicada nesta página. Última revisão: novembro de 2026.')],
    }),
  ];
  return {
    route: ROUTES.privacy,
    kind: 'page',
    inSitemap: true,
    httpStatus: 200,
    seo: seo(T('Política de privacidade'), `Como a ${BRAND.name} trata os dados de quem visita o site e usa o formulário de contato.`, ROUTES.privacy),
    rscDocument: null,
    cmsDocument: null,
    sections,
    components: [],
  };
}

function buildNotFound() {
  return {
    route: '/this-page-does-not-exist',
    kind: 'not-found',
    inSitemap: false,
    httpStatus: 404,
    seo: { ...seo(T('Página não encontrada'), 'Página não encontrada', null, null, 'noindex'), og: {}, twitter: {} },
    rscDocument: null,
    cmsDocument: null,
    sections: [],
    components: [],
  };
}

async function buildPages() {
  const pages = [...(await buildAbout()), buildContact(), buildPrivacy(), buildNotFound()];
  out('pages.json', { $meta: { ...meta, count: pages.length }, pages });
}

// ------------------------------------------------------------------------------------------------ settings / taxonomies / themes
function buildSettings() {
  const privacy = 'SAIBA MAIS NA POLÍTICA DE PRIVACIDADE';
  const main = `ESTE SITE USA COOKIES DE ANÁLISE APENAS SE VOCÊ ACEITAR. ${privacy}.`;
  out('settings.json', {
    $meta: { ...meta, note: 'Only header and cookieBanner are read; brand facts live in src/content/brand.ts.' },
    header: {
      data: {
        logo: img(BRAND.assets.markWhiteSvg, 782, 978, BRAND.name),
        news_cta_text: 'Novidades',
        news_cta_link: ROUTES.news,
      },
    },
    cookieBanner: {
      data: {
        description: main,
        accept_text: 'Aceitar',
        decline_text: 'Recusar',
        main_text: [{ type: 'paragraph', text: main, spans: [{ start: main.indexOf(privacy) + 'SAIBA MAIS NA '.length, end: main.indexOf(privacy) + privacy.length, type: 'hyperlink', data: { link_type: 'Document', type: 'page', uid: ROUTES.privacy.slice(1), url: ROUTES.privacy, isBroken: false } }], direction: 'ltr' }],
      },
    },
  });
}
function buildTaxonomies() {
  const item = (uid, name, extra = {}) => ({ uid, id: uid, name, display_order: null, disable_filter: false, doc: {}, ...extra });
  out('taxonomies.json', {
    $meta: meta,
    zones: { customType: 'case_study_zone', fields: ['zone_name'], items: Object.entries(KINDS).map(([u, n]) => item(u, n)) },
    features: { customType: 'case_study_feature', fields: ['feature_name'], items: Object.entries(CATEGORIES).map(([u, n]) => item(u, n)) },
    services: { customType: 'case_study_service', fields: ['service_name'], items: [] },
    clients: { customType: 'client', fields: ['client_name'], items: [item('olwtelet', BRAND.name, { disable_filter: true, hide_from_about_page: true })] },
    filterPanelOrder: {},
    departments: { customType: 'department', items: [DEPARTMENT] },
    employees: { customType: 'employee', items: [CREATOR] },
    awardRecognitions: { customType: 'award_recognition', items: [] },
  });
}
function buildThemes() {
  const map = {
    '/': { primaryColor: '#FFFFFF', secondaryColor: '#000000' },
    [ROUTES.about]: { primaryColor: '#FFFFFF', secondaryColor: '#202020' },
    [aboutSectionPath('studio')]: { primaryColor: '#FFFFFF', secondaryColor: '#202020' },
    [aboutSectionPath('process')]: { primaryColor: '#000000', secondaryColor: '#DFDFDF' },
    '/[uid]': { primaryColor: '#FFFFFF', secondaryColor: '#202020' },
  };
  for (const p of PROJECTS) map[projectPath(p.uid)] = { ...p.theme };
  // Novidades and its posts: merged at load time from src/content/novidades.ts (src/lib/content.ts getPageThemes), so a
  // new post needs no regeneration
  out('page-themes.json', {
    $meta: meta,
    defaults: { initial: { primaryColor: '#000000', secondaryColor: '#DFDFDF' }, fallback: { primaryColor: '#FFFFFF', secondaryColor: '#202020' } },
    map,
  });
}

await buildProjects();
buildHome();
await buildPages();
buildSettings();
buildTaxonomies();
buildThemes();
