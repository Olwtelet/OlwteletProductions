# scripts/brand/owner-checks

Verificações da rodada de ajustes pedida pelo proprietário (17/11/2026). Rodam contra o servidor local
(`http://localhost:3000`, só requisições GET), no Chrome com as configurações normais: nenhuma flag de autoplay, nenhuma
mudança de configuração do navegador.

**URLs em português (21/11/2026).** `tab-title`, `image-audit`, `modal-restore`, `modal-reappear`, `contact-hover`, `narrow-widths` e `process-narrative` usam as URLs atuais (`/projetos/…`, `/companhia/…`, `/contato`, `/politica-de-privacidade`). `owner-states`, `review-fixes`, `review2-fixes` e `../verify-olwtelet.mjs` ficaram como estavam: verificam a versão anterior (URLs em inglês, o botão de som e o "Vamos conversar" do cabeçalho, removidos em 21/11/2026) e servem de registro das rodadas em que foram usados.

| Script | O que faz |
|---|---|
| `owner-states.mjs <saída> [seções]` | Grava os estados que falharam. Seções: `cta,sound,process,studio,contact,modal,grid`. Gera capturas PNG, vídeos (webm) e `states.json`. |
| `grid-flicker.mjs <saída> [configurações]` | Mede a cintilação das linhas do grid em movimento. |
| `contact-hover.mjs <saída>` | Confere os cards do contato em 390, 768, 1024, 1280, 1440, 1920 e 2560 px. Com mouse: hover e foco por teclado. Com toque (390 e 768): toque real em cada card, com a ação do card cancelada para medir a mesma etapa. Em 768 px roda das duas formas. |
| `review-fixes.mjs <saída>` | Confere as correções feitas depois da revisão independente da rodada (acento do título, folga do "Ver todos os projetos" sobre a navegação, primeiro toque no botão de som, filtro do contato, cores de Processo, cards no toque, Enter no header, foco e rolagem na volta do modal). Gera `review-fixes.json` e capturas do fim da página de projeto. |
| `review2-fixes.mjs <saída>` | Confere as correções da revisão final, com estes casos:<br>• som numa rede lenta simulada pelo DevTools (troca de página com a trilha carregando, desligar e religar);<br>• política e 404 abertas direto;<br>• Espaço mantido no botão de som;<br>• clique e toque duplo no X;<br>• dois registros `/contact` no histórico;<br>• fechar logo após Voltar;<br>• Tab e troca de etapa pelo teclado no contato;<br>• "Ver todos os projetos" focado por Tab.<br>Gera `review2-fixes.json` e capturas `cta-tab-*.png`. Nos fechamentos (`quickClose`, `forwardThenClose`), `steps` dá cada mudança de posição como [quadro depois do fechamento, scrollY]. |
| `modal-restore.mjs <saída>` | Segunda rodada (18/11/2026). Fluxo Estúdio em 1200 → contato → Política → Voltar → X ou Esc a 150, 300 e 700 ms do Voltar em 1440 × 900; em 390 × 844, X (toque) a 150, 300 e 700 ms e Esc a 150 ms; e o mesmo com X a 150 ms sobre Processo e sobre o Veil. Os tempos contam do próprio evento de histórico (um ouvinte de `popstate` registrado no início do documento, antes do app), e o fechamento é agendado a partir dele; `appHandledBackMs` é quanto o app levou para tratar o Voltar. Um registro por quadro, do Voltar até 2,5 s depois do fechamento: scrollY, o diálogo (aberto, opacidade) e a URL. `awayAfterClose` conta os quadros, a partir do X ou Esc, em que a página não está onde o visitante a deixou (mais de 2 px), inclusive com o modal ainda opaco. `closeMs` é a duração do esmaecimento; `longTasks`, os bloqueios da página depois do Voltar. Mede também o Avançar menos de 500 ms depois de Estúdio montar (`forwardSoon`), uma rolagem logo depois do fechamento (roda e toque), o contato aberto direto, dois registros `/contact`, Voltar → rolar → Avançar, e o clique duplo no X. Gera `modal-restore.json` e duas tiras de quadros (screencast iniciado antes do Voltar). |
| `modal-reappear.mjs <saída> [execuções]` | Segunda rodada. Tempo do evento de histórico (Voltar da política) até o primeiro quadro apresentado que já não é a política, sobre Estúdio e Processo, em 1440 × 900 e 390 × 844. Compara o caminho atual (seções montadas no Voltar) com o do atraso de 500 ms (o registro da posição é apagado antes de ir à política). Registra também as tarefas longas. Gera `modal-reappear.json`. |
| `process-narrative.mjs <saída>` | Segunda rodada. Processo de 320 a 2560 px: o texto de cada linha do título, da introdução e de cada etapa; os rótulos de cada figura contra a borda do desenho; o que passa da largura da janela; a altura da página. Gera `process.json` e capturas do título e das etapas, com os elementos fixos ocultos. |
| `narrow-widths.mjs <saída> [--block-external]` | Confere as correções de 320 px, de 300 a 2560 px. Com `--block-external`, roda sem as fontes da Adobe (a ballinger-mono dos contatos de Estúdio). No rodapé (Estúdio, Processo, política): a menor distância horizontal entre uma linha do bloco da direita (e-mail, site) e uma do bloco da esquerda na mesma altura (negativa = sobreposição), e o texto que sai ao copiar o e-mail. Em Estúdio: a coluna de contatos e suas linhas. Em todas: a largura do documento e o que passa da largura da janela (caixas e linhas de texto fora de áreas recortadas). Gera `narrow.json` e capturas de cada bloco: sem os elementos fixos e com a imagem central sorteada mascarada, para comparar duas execuções pixel a pixel. |
| `tab-title.mjs <url-base> <saída>` | 19/11/2026. Título da aba em qualquer endereço (servidor local ou deployment da Vercel). No HTML do servidor: os `<title>` de `/`, `/index`, dos dois projetos, de Estúdio, Processo, contato, política, de Novidades e das duas publicações (desde 21/11/2026), de uma página, de um projeto e de uma publicação inexistentes, de `/500` e de `/_global-error`, com status, `og:title` e `twitter:title`. No navegador, em desktop e celular, o `document.title` de cada rota e estes percursos:<br>• home → Estúdio → Processo → contato → Esc → política pelo rodapé → Voltar → Avançar → recarregar;<br>• projeto → política por navegação interna (`router.push`, a mesma transição de um link; as páginas de projeto não têm rodapé) → recarregar → Voltar ao projeto → Avançar;<br>• projeto e depois Estúdio → contato → política pelo link do modal → Voltar.<br>Um MutationObserver registra todo título exibido. Ele e um laço de `requestAnimationFrame` contam os momentos sem nenhum `<title>` (`noTitle`, `noTitleFrames`). Ganchos em `insertBefore`/`appendChild` contam os `<title>` inseridos enquanto `document.title` está vazio (`emptyTitleInserts`): um estado que começa e termina na mesma tarefa, invisível ao observador e aos quadros, mas que o título interno da aba pode seguir por um instante. Ganchos em `removeChild` contam as remoções que deixam o documento sem `<title>` (`removedToZero`). Esse contador é só informativo: o documento de erro do 404 de um segmento dinâmico do Next limpa o `<head>` assim ao renderizar no cliente. Todo título deve ser exatamente "Olwtelet Productions", o documento nunca pode ficar sem título e nenhum `<title>` vazio pode ser inserido. Gera `tab-title.json`. |
| `image-audit.mjs <url-base> <saída>` | 19/11/2026. Todas as imagens do site em qualquer endereço, em desktop e celular: home (grid e lista), os dois projetos, Estúdio, Processo, contato (com hover nos cards), política (rodapé) e, desde 21/11/2026, Novidades e as duas publicações. Cada `<img>` exibida é levada à tela (inicia o carregamento preguiçoso) e aguardada; registra `src`, `currentSrc`, `srcset`, `naturalWidth` × `naturalHeight` e o resultado de `decode()`. Também registra toda resposta de imagem (inclusive `/api/img` e as texturas do grid) com status, e toda requisição que falhou. Uma `<img>` que o layout não exibe é marcada como não exibida, não como quebrada. `ONLY=desktop:studio,…` roda só esses casos. Gera `image-audit.json`. |
| `audio-tracks.mjs <url-base> <saída>` | 21/11/2026. A música de fundo no navegador, sem mudar a página. Um script de inicialização registra cada trilha iniciada e encerrada (o arquivo é identificado pela duração decodificada) e cada rampa do filtro do contato. A trilha só é liberada por um clique ou toque real. Casos:<br>• `pref`: um "desligado" salvo pela versão anterior é apagado, e a música toca no primeiro clique;<br>• `project`: Estúdio → Filmes, com a composição do projeto;<br>• `rapid`: quatro trocas de projeto a 250 ms uma da outra, e no fim só a trilha da última página;<br>• `contact`: o modal sobre um projeto baixa a trilha a 300 Hz sem iniciar outra, e fechar devolve 10 kHz;<br>• `news`: uma publicação toca a trilha do seu projeto, o índice a da Companhia, e Voltar/Avançar acompanham;<br>• `slow`: com a rede a 150 KB/s e sem cache, uma composição que ainda baixava quando o visitante saiu nunca começa depois;<br>• `phone`: um toque em 390 × 844 libera o áudio.<br>Em todos os casos, no máximo duas trilhas soam juntas por mais de 120 ms, e a sobreposição dura no máximo 1,6 s (o crossfade). Gera `audio-tracks.json`. |
| `audio-levels.mjs <url-base> <saída>` | 09/12/2026. O que o site manda para os alto-falantes. Um script de inicialização liga um `AnalyserNode` à saída do contexto de áudio, sem mudar a página, e o áudio é liberado por uma tecla real (Tab). Mede:<br>• o nível RMS da música em Companhia, Filmes e Veil, durante 8 s depois do fade de entrada;<br>• a janela de 50 ms mais alta e o pico nos 2,5 s depois de um clique que dispara os efeitos de transição: Estúdio → Filmes (clique + riser) e Filmes → home (clique + swipe).<br>Os valores são dBFS sem ponderação, para comparar builds. Gera `audio-levels.json`. |
| `novidades-ux.mjs <url-base> <saída>` | 21/11/2026. Novidades e o cabeçalho com mouse, teclado e toque:<br>• no cabeçalho, em 1440 e 390 px, só o link da marca e o botão Novidades ocupam espaço ou recebem foco;<br>• Tab a partir do topo de /novidades, com o foco visível em cada parada; Enter numa entrada do índice abre a publicação, e Tab alcança "Voltar para Novidades";<br>• o botão do cabeçalho abre /novidades com aria-current;<br>• toque numa entrada e no "Voltar";<br>• com `prefers-reduced-motion`, nenhuma animação de abertura corre, nenhuma imagem fica recortada ou invisível;<br>• os rótulos da navegação inferior não se encostam (320, 390, 768 e 1440 px).<br>Gera `novidades-ux.json`. |

## `owner-states.mjs`

O que cada seção registra:
- `cta`: fonte, quebra de linha e corte do "Ver todos os projetos" nas páginas de projeto.
- `sound`: primeira visita, primeiro clique, navegação, desligar, recarregar com a escolha salva e religar, pelo mouse e
  pelo teclado.
- `modal`: as passagens contato → política, X, Esc, X duas vezes, Voltar/Avançar, Enter dentro do modal sobre a home e
  acesso direto.
- `grid`: arraste lento, rápido e soltura, em DPR 1 e 2, 2560 px e celular.

O som é observado sem mudar o comportamento:
- um script de inicialização conta os AudioContexts e as faixas longas em execução;
- um AnalyserNode ligado à saída mede o nível real do sinal (RMS), não só o rótulo.

## `grid-flicker.mjs`

Configurações: `d1440x1, d1440x2, w2560x1, t768x2, m390x2, d1440r`. A última carrega em 1680×1050 e depois reduz a janela.

O script arrasta o grid em passos de 1 px e captura cada passo após dois quadros. Numa região de células vazias, calcula:
- `dE`: o salto médio da energia de luminância entre quadros;
- `peak_cv`: a variação do brilho de pico das linhas;
- o número de linhas visíveis.

Também registra o nível gráfico e se os render targets acompanham o canvas, pelos hooks de `window.__WG_DEBUG__`.

### `--pin-high` (só para teste)

Vale para `grid-flicker.mjs` e para a seção `grid` de `owner-states.mjs`.

Quando outro programa ocupa a GPU (um jogo aberto, por exemplo), o PerformanceMonitor da página cai para o nível
gráfico baixo, sem pós-processamento. As linhas passam então a ser medidas num caminho de renderização diferente do da
linha de base.

Com a opção, o script devolve o nível alto pela store de `__WG_DEBUG__` antes de cada quadro capturado. Ele também
registra cada queda e cada reposição: `env.pin` no `flicker.json`, `grid-*` no `states.json`.
