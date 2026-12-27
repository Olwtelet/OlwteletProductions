# Material do Veil

Fontes da página `/projetos/veil`, do grid, das publicações em Novidades e da imagem de compartilhamento (via
`scripts/brand/build-brand-assets.mjs`, tarefas `veil`, `veil-launch` e `atlas`, e `scripts/brand/veil-art.mjs`).

**Rodada nova, pasta nova.** O site serve as imagens com cache de um ano no mesmo endereço. Por isso, a cada atualização
do jogo, as capturas entram numa pasta com a data, aqui e em `public/projects/veil/`, e a data muda em `VEIL_ROUND`
(`build-brand-assets.mjs`), `VEIL_NOW` (`build-content.mjs`) e `VEIL_UPDATE` (`src/content/novidades.ts`).

## `2026-12-26/`: a versão atual

- Versão do jogo: commit `65ebe98`. O CSS gerado desse commit é idêntico, byte a byte, ao que estava publicado em
  https://veilgame.pages.dev/ nesse dia.
- Navegador: Google Chrome (Playwright) com placa de vídeo, pt-BR, densidade 2×. `d-*` em 1440×900 (arquivo 2880×1800);
  `m-*` em 390×844 (780×1688).
- **As telas de partida não são do site publicado.** O jogo pede uma conta Google, então elas vêm do build de produção da
  mesma versão, num ambiente local isolado, com quatro jogadores fictícios (Iris, Corvo, Teo e Bruno) conduzidos por um
  roteiro. A página e a publicação dizem isso.
- Os quatro quadros, as telas de celular (menos o convite) e o fim de partida são de uma partida só, na ordem em que
  aconteceram. O convite e a mesa com facções são de outra.

| Arquivo | Conteúdo |
|---|---|
| `d-declara-com-regente` | Iris declara Taxas; tem a Lâmina e o Regente |
| `d-contestacao-perdida` | Corvo contesta e perde uma influência; o Regente está à mostra |
| `d-declara-sem-regente` | Iris declara Taxas de novo, agora com a Lâmina e a Guardiã |
| `d-blefe-descoberto` | Corvo contesta outra vez; Iris escolhe a influência que perde |
| `d-mesa-com-faccoes` | mesa com facções, Mecenas e Arlequim; Teo declara Cooperação |
| `d-vitoria`, `m-derrota` | o fim de partida para quem venceu e para quem perdeu |
| `m-contestar`, `m-blefe-descoberto` | a segunda declaração de Iris na tela de Corvo, antes e depois da dúvida |
| `m-convite` | o convite, com as expansões da mesa (o código é da partida local, não abre nada) |
| `makicoser-*.webp` | a dealer nas cinco luzes, 1600×1200, pintadas pelo código do jogo (`design/assets/makicoser`) sem mudança no desenho |
| `d-algoz`, `d-luto`, `d-aurora`, `d-acoes-com-expansoes` | referência; o site não as usa |

## Raiz: a versão do lançamento (23/12/2026)

Commit `6791436`, publicado nesse dia, com o mesmo método. `d-inicio`, `m-inicio` e `d-regras` são do site publicado, só
com GET. A publicação "Veil está no ar" continua com as imagens dessa data (`d-declara-sem-regente`, `d-mesa-privada`,
`m-contestar`, `m-influencia-revelada` e a capa com as seis cartas em leque). As outras ficam como registro.

## Vetores

`vetores/` tem as dez cartas, os sigilos, as duas facções, o verso e as peças da marca, copiados do repositório do jogo sem
alteração. `vetores/pagina-principal/` tem as camadas de duas cenas da página principal do jogo: a corte debruçada (capa e
imagem de compartilhamento) e a mão erguida (grid). A caixa de cada camada, em `veil-art.mjs`, é a das tabelas geradas do
jogo (`apps/web/src/paginas/landing/arte/*.gerado.ts`).

## O que não usar

O perfil do Veil tem cinco fundos de coleção feitos a partir de imagens de anime de terceiros. O registro do jogo
(`docs/THIRD_PARTY_ASSETS.md`) limita o uso deles ao topo do perfil e à galeria, fora de divulgação. Este site não os mostra,
e por isso não há captura da cena "vida no Veil" da página principal.

A dealer é, por decisão do proprietário, a personagem das imagens que ele enviou. O mesmo registro diz que o direito de uso
da personagem é assunto dele, e isso vale também para as imagens dela neste site.

## Fontes

`public/fonts/veil/`: Anybody (Black Italic) e Archivo, as mesmas do jogo, em subconjunto latino. SIL Open Font License
1.1, com o texto da licença ao lado de cada uma.
