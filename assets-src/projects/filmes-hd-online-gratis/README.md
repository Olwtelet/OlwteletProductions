# Filmes HD Online Grátis: material do projeto

## Capturas de 16/11/2026

Capturas da interface publicada em https://filmeshdonlinegratis.vercel.app/, usadas na publicação
"Filmes HD Online Grátis está no ar", em Novidades, e nos carrosséis de Companhia (via `scripts/brand/build-brand-assets.mjs`,
tarefa `cases`). Até 23/12/2026 também ilustravam a página do projeto, o grid e a imagem de compartilhamento.

- Data: 16/11/2026.
- Navegador: Google Chrome (Playwright, sem interface), idioma pt-BR, densidade 2×.
- Tamanhos: `d-*` em 1440×900 (arquivo 2880×1800); `m-*` em 390×844 (arquivo 780×1688).
- Navegação apenas com GET; os únicos cliques foram os controles de interface "Entrar" (abertura) e "Fechar" (dica de
  navegação). Nenhum formulário enviado, nenhum cookie aceito.
- `d-home` e `m-home` foram recapturadas em quadros em que o efeito de glitch do título não estava ativo.

| Arquivo | Conteúdo |
|---|---|
| `d-home`, `m-home` | página inicial com a sessão em destaque |
| `d-home-drag` | página inicial depois de arrastar o conteúdo |
| `d-programacao`, `m-programacao` | programação em modo de cenas |
| `d-sobre`, `m-sobre` | página Sobre |
| `d-sessao`, `m-sessao` | página de uma sessão (topo) |
| `d-sessao-18`, `m-sessao-18` | ficha técnica |
| `d-sessao-33` | elenco e galeria |
| `d-sessao-50`, `m-sessao-50` | leituras |
| `d-sessao-70`, `m-sessao-70` | ficha da sessão e bloco "Na sala" |
| `d-sessao-86`, `m-sessao-86` | rodapé com RSS, navegação e contato |

As imagens mostram cenas dos filmes da programação como parte da interface do site.

## Capturas de 23/12/2026 (`2026-12-23/`)

As cinco telas de "Cinco canais", na página do projeto, com o site já na abertura nova.

- Mesmo método: Google Chrome (Playwright, sem interface), pt-BR, densidade 2×, só GET. Cliques: "Entrar" e "Fechar".
- `d-*` em 1440×900 e `m-*` em 390×844. A sessão é Sisu, a próxima da programação naquele dia.

| Arquivo | Conteúdo |
|---|---|
| `d-home`, `m-home` | página inicial, com a próxima sessão |
| `d-programacao`, `m-programacao` | programação em modo de cenas |
| `d-sessao`, `m-sessao` | topo da página da sessão |
| `d-leituras`, `m-leituras` | leituras |
| `d-na-sala`, `m-na-sala` | bloco "Na sala" |

## Abertura, trilha e programação (`abertura.json`)

Não são capturas: são os arquivos do próprio site, copiados do repositório dele por `scripts/brand/sync-filmes.mjs`.
`abertura.json` guarda o commit de origem e o SHA-256 de cada um. Para atualizar depois de uma mudança no Filmes:

```powershell
node scripts/brand/sync-filmes.mjs
```

```powershell
node --no-warnings scripts/brand/build-content.mjs
```

Se a abertura mudou, rode também `node --no-warnings scripts/brand/build-brand-assets.mjs cases atlas`, que redesenha com
ela a capa, o quadro da home e a imagem de compartilhamento (`scripts/brand/filmes-art.mjs`). Se os tempos dela mudaram, o
worker para com um erro claro e a página mostra a imagem parada até `scene/protocol.ts` ser acertado.
