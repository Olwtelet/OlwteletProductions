# Material do Veil

Fontes da página `/projetos/veil`, do grid, da publicação em Novidades e da imagem de compartilhamento (via
`scripts/brand/build-brand-assets.mjs`, tarefas `veil` e `atlas`, e `scripts/brand/veil-art.mjs`).

## Capturas

- Data: 23/12/2026. Versão do jogo: commit `6791436`, a que estava publicada em https://veilgame.pages.dev/ nesse dia.
- Navegador: Google Chrome (Playwright), pt-BR, densidade 2×. `d-*` em 1440×900 (arquivo 2880×1800); `m-*` em 390×844
  (780×1688).
- `d-inicio`, `m-inicio` e `d-regras` são do site publicado, só com GET.
- **As telas de partida não são do site publicado.** O jogo pede uma conta Google, então elas vêm do código da mesma
  versão, rodando num ambiente local isolado, com quatro jogadores fictícios (Iris, Corvo, Teo e Bruno) conduzidos por
  um roteiro. A página e a publicação dizem isso ("partidas de demonstração com jogadores fictícios").
- As quatro telas do quadrinho são de uma partida só, na ordem em que aconteceram.

| Arquivo | Conteúdo |
|---|---|
| `d-declara-com-regente` | Iris declara Taxas; tem a Lâmina e o Regente |
| `d-contestacao-perdida` | Corvo contesta e perde uma influência; o Regente voltou ao baralho e entrou a Guardiã |
| `d-declara-sem-regente` | Iris declara Taxas de novo, agora com a Lâmina e a Guardiã |
| `d-blefe-descoberto` | Corvo contesta outra vez; Iris escolhe a influência que perde |
| `d-mesa-privada` | a mesa privada antes da partida (o código é da partida local, não abre nada) |
| `d-vitoria`, `m-derrota` | o fim de partida para quem venceu e para quem perdeu |
| `m-contestar`, `m-influencia-revelada` | a mesa no celular: a hora de contestar e a influência já cortada |
| `d-inicio`, `m-inicio`, `d-regras` | páginas públicas, guardadas como referência; o site não as usa |

## Vetores

`vetores/` tem as seis cartas, os sigilos, o verso e as peças da marca (retícula, estilhaços, cristais), copiados do
repositório do jogo sem alteração. A capa, a imagem de compartilhamento e a do grid são compostas com eles.

## Fontes

`public/fonts/veil/`: Anybody (Black Italic) e Archivo, as mesmas do jogo, em subconjunto latino. SIL Open Font License
1.1, com o texto da licença ao lado de cada uma.
