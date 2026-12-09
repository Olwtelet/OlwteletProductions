# Trilhas de fundo das páginas de projeto

Duas composições originais, uma por página de projeto, escolhidas pelo `uid` do projeto:

| uid | arquivo | período do loop | `loopStart` → `loopEnd` |
| --- | --- | --- | --- |
| `filmes-hd-online-gratis` | `public/assets/sounds/projects/filmes-hd-online-gratis.mp3` | 90 s (24 compassos de 4/4 a 64 bpm) | 2 s → 92 s |
| `veil` | `public/assets/sounds/projects/veil.mp3` | 80 s (24 compassos de 5/4 a 90 bpm) | 2 s → 82 s |

Os dois arquivos são MP3 de 128 kbps, estéreo, 44,1 kHz (1,50 MB e 1,34 MB).

## Arquivos desta pasta

- `compose.mjs` é o gerador. Ele contém a partitura das duas peças escrita como dados (seções, compassos, acordes com vozes explícitas, frases, células de motivo e suas transformações) e os instrumentos, efeitos e a mixagem. Renderiza os WAV, codifica os MP3 e grava `tracks.json`.
- `analyze.mjs` mede os MP3 **depois de decodificados pelo Chrome**, ou seja, o que o navegador toca: loudness, pico, espectro, loudness por compasso, costura do loop, cliques e distinção entre as peças. Também gera as audições e acrescenta as medidas a `tracks.json`.
- `transcode-mp3.ps1` faz a conversão WAV → MP3 com o codificador Media Foundation do próprio Windows (perfil fixado em 44,1 kHz, 2 canais). Nenhuma ferramenta é baixada.
- `tracks.json` é o manifesto: período `P`, margem `M`, `loopStart`/`loopEnd` em segundos e em amostras, tonalidade, compasso, forma, ataques por segundo segundo a partitura, hashes dos WAV e dos MP3, a atuação do limitador e as medidas no arquivo decodificado.
- `sync-site-tracks.mjs` copia `src`, `loopStart` e `loopEnd` de `tracks.json` para `src/content/project-tracks.json`, que o site lê. Os valores atuais (2 → 92 e 2 → 82) já estão sincronizados.

## Como regenerar

No Windows, a partir da raiz do repositório:

```sh
node scripts/audio/compose.mjs          # renderiza, codifica os dois MP3 e grava tracks.json
node scripts/audio/analyze.mjs          # decodifica no Chrome, mede, gera as audições e atualiza tracks.json
node scripts/audio/sync-site-tracks.mjs # só é necessário se P, M ou o nome do arquivo mudarem
node scripts/audio/measure-site-levels.mjs # mede todos os sons do site e grava o nível de cada um
```

**Nível no site (09/12/2026):** os arquivos continuam masterizados como descrito abaixo, mas o site não os toca mais no
nível cheio. `measure-site-levels.mjs` mede cada som do site no arquivo decodificado pelo Chrome e grava
`src/content/sound-levels.json`, que `audioEngine.ts` aplica:
- a música de todas as páginas vai a -20 LUFS integrados: as duas composições tocam 7,4 dB abaixo do arquivo;
- os efeitos vão a um máximo momentâneo de -22 LUFS;
- nenhum som é aumentado.

Depois de regenerar uma trilha, rode também esse script.

Nesta máquina, `compose.mjs` levou entre 20 s e 3 min por peça, conforme a carga, mais uns 10 s de codificação por peça. `analyze.mjs` leva cerca de 1 min.

Variantes:

- `node scripts/audio/compose.mjs veil` renderiza uma peça só, indicada pelo uid.
- `node scripts/audio/compose.mjs --no-encode` grava os WAV e `tracks.json`, sem codificar.
- `node scripts/audio/compose.mjs --dry` só grava os WAV. Não codifica e não mexe em `tracks.json`.
- `node scripts/audio/compose.mjs --diag` mostra também a loudness por compasso, o espectro em 1/3 de oitava, a loudness pelos filtros do site e onde o limitador do master atua (compasso:tempo).
- `node scripts/audio/compose.mjs --stems` grava cada instrumento, já equalizado e antes do aparador de picos, em `.cache/audio/stems/`, para diagnóstico.
- `node scripts/audio/analyze.mjs --refs` mede só as referências.

Requisitos: Node (as medidas abaixo foram feitas com o v26.13.0), o Playwright que já está em `node_modules` e o Google Chrome instalado (canal `chrome`, sem janela). Para codificar, o Windows PowerShell 5.1. Nada é instalado nem baixado.

O que cada etapa grava em `.cache/audio/` (pasta ignorada pelo git):

- `<uid>-loop.wav`: um período exato do loop.
- `<uid>-encode.wav`: o que vai para o codificador.
- `<uid>-audition.wav`: o MP3 decodificado, recortado entre `loopStart` e `loopEnd` e tocado 2,5 vezes, como o site toca. A costura passa duas vezes. **É este o arquivo para julgar a qualidade.**
- `<uid>-audition.mp3`: a mesma audição recodificada, só por conveniência. É de segunda geração.
- `analysis.json`: o relatório completo.

**Determinismo:** todo ruído vem de um gerador pseudoaleatório com semente fixa (mulberry32), e o dither do PCM de 16 bits também tem semente fixa. Rodar `compose.mjs` de novo produz WAV idênticos byte a byte; os hashes ficam em `tracks.json`. Os MP3 completos também saem idênticos. O Media Foundation às vezes perde os últimos quadros (cerca de uma vez em quatro), então `transcode()` em `analyze.mjs` codifica de novo até o maior resultado aparecer duas vezes. A garantia vale para a mesma versão do Node/V8, porque seno, exponencial e tangente hiperbólica vêm do V8.

## Loop sem costura, à prova do codec

1. **Período exato.** Cada peça dura exatamente `P` segundos, com um número inteiro de compassos e de amostras: 3 969 000 amostras em Filmes, 3 528 000 em Veil.
2. **Renderização circular.** As notas são somadas num buffer circular de `P` segundos. A cauda de uma nota que passa do fim continua no início, o que equivale a renderizar três períodos e guardar o do meio. Atravessam a costura assim:
   - em Filmes, a frase da palheta do compasso 24 e o acorde antecipado;
   - em Veil, o drone, o pad de vidro e o Sol♯ suspenso.
3. **Efeitos sem quebra.** Todo efeito com estado roda sobre a entrada periódica: filtros, compressor, eco e reverb. Há uma passada de aquecimento e uma passada guardada. Os primeiros 6 s de uma terceira passada são comparados com a guardada; é ali que qualquer diferença de estado inicial apareceria. A diferença fica abaixo de 2e-13, ou seja, a saída é periódica. O limitador é circular.
4. **Modulações que fecham.** Toda modulação lenta tem um número inteiro de ciclos por loop:
   - Filmes: wow da fita com 40 ciclos (0,44 Hz), flutter com 540 (6 Hz), auto-pan com 36, filtro do pad com 6, tremor do projetor com 2160 (24 Hz).
   - Veil: curvas de ganho de cada parcial do drone (1 a 4 ciclos) e do pad de vidro (2 a 5 ciclos), pressão do "arco" do drone com 3 ciclos, respiração do ar com 4.
   - Nas duas peças, as curvas de intensidade e de tensão têm período `P`, e todo ruído é um buffer de `P` segundos.
5. **Margens para o codec.** O MP3 contém `[últimos M s do loop] + [loop] + [primeiros M s do loop]`, com `M = 2 s`. O site toca a partir de `loopStart = M` e repete entre `loopStart` e `loopEnd = M + P`. O atraso do codificador mais o do decodificador (529 amostras no Chrome) só desloca o conteúdo dentro das margens, e o ponto de volta cai sempre no mesmo instante musical.

A verificação da costura, sobre o MP3 decodificado, mede quatro coisas. Para passar, todas precisam valer nos dois canais.

- **Salto de amostra** entre `loopEnd` e `loopStart`. Precisa ficar abaixo do percentil 99,9 dos passos dentro do loop.
- **Diferença RMS em 50 ms** entre o que toca depois da volta e a continuação verdadeira (o pós-roll). Precisa ficar abaixo da maior diferença em outras janelas que repetem o mesmo trecho, que é o ruído do próprio codec.
- **Energia de alta frequência em 50 ms** centrada na costura, na reprodução em loop, contra o sinal contínuo no mesmo instante. Precisa ficar abaixo de 1,25×.
- **Teste fino de 3 ms.** Energia acima de 4 kHz numa janela de 3 ms exatamente na junção, contra o contínuo (abaixo de 1,25×) e contra a vizinhança de 300 ms (abaixo do máximo dela). Um clique curto apareceria aqui.

A análise também varre o loop inteiro atrás de cliques: janelas de 2 ms acima de 5 kHz, comparadas com a mediana local.

Resultados (L / R):

| | salto (p99,9 no loop) | dif. na costura (máx. em outras janelas) | HF 50 ms | HF 3 ms (máx. da vizinhança) | cliques no loop |
| --- | --- | --- | --- | --- | --- |
| Filmes | 0,027 / 0,023 (0,057 / 0,075) | 0,0104 / 0,0104 (0,0139 / 0,0135) | 1,01 / 1,00 | 1,05 / 1,04 (0,0040 ≤ 0,0046) | 0 |
| Veil | 0,006 / 0,006 (0,068 / 0,060) | 0,0001 / 0,0001 (0,0077 / 0,0065) | 1,00 / 1,00 | 0,99 / 1,00 (0,0023 ≤ 0,0027) | 0 |

Musicalmente, a volta também não soa como recomeço:

- **Filmes.** Os compassos 23-24 terminam num C7sus4(9) que não resolve. A palheta atravessa a costura: o Si♭ do compasso 24 resolve no Lá♭ do tempo 1. A loudness de curto prazo sobe só 1,2 LU do compasso 24 para o 1.
- **Veil.** O motivo entra na 6ª colcheia do compasso 1, não no tempo 1. O Sol♯ do compasso 23 ainda soa quando o Lá chega, e a loudness desce 0,9 LU na volta, no meio da curva que esvazia de IV para I.

## Loudness

A loudness integrada segue a ITU-R BS.1770-4: ponderação K, blocos de 400 ms, gating absoluto de -70 LUFS e relativo de -10 LU. Tudo é medido no arquivo decodificado pelo Chrome. Os arquivos de referência são mono, e um arquivo mono é medido como o site o toca: o mesmo sinal nos dois canais.

| arquivo | LUFS como tocado | (mono contado 1×) | pico de amostra | por um passa-altas de 200 Hz (alto-falante pequeno) |
| --- | --- | --- | --- | --- |
| `project.mp3` (referência) | **-11,84** | -14,85 | -0,83 dBFS | -16,52 |
| `other.mp3` | -17,13 | -20,14 | -5,11 dBFS | -20,99 |
| `grid.mp3` | -17,37 | -20,38 | -2,82 dBFS | -30,73 |

A meta é a loudness de `project.mp3`, que até agora tocava em todas as páginas de projeto. É alta para uma trilha de fundo, mas não extrema, e manter o nível evita um salto de volume entre páginas de projeto. As duas trilhas novas são normalizadas para -12,5 LUFS no WAV, com pico limitado a -1,8 dBFS. Decodificadas, ficam 0,73 LU abaixo da referência, dentro de ±1 LU com folga para a variação do codec.

| trilha (um período, decodificado) | LUFS | pico | pelo passa-baixa de 10 kHz do site | pelo de 300 Hz (modal de contato) | alto-falante pequeno | LRA |
| --- | --- | --- | --- | --- | --- | --- |
| Filmes HD Online Grátis | -12,57 | -1,67 dBFS | -12,55 | -13,63 | -14,62 | 3,0 LU |
| Veil | -12,57 | -1,66 dBFS | -12,55 | -13,54 | -15,05 | 5,8 LU |

- **Diferença entre as duas:** 0,00 LU.
- **Modal de contato:** com o passa-baixa de 300 Hz, as duas continuam presentes, cerca de 1 LU abaixo. Em Filmes isso vem do pulso grave, do pad e do corpo do piano; em Veil, dos drones, do pad de vidro e das cordas graves.
- **Alto-falante pequeno:** num notebook ou celular, as duas soam de 1,5 a 2 LU mais altas que `project.mp3`, cuja energia está toda em 63-100 Hz. É uma consequência de mixagens com mais médios; a exigência é a loudness integrada, que está cumprida.

## Peça 1 — Filmes HD Online Grátis

*Sala de projeção tarde da noite: calor de fita, profundidade, um pulso discreto.*

- **Tonalidade:** Fá menor com cor dórica. O Si♭9, IV maior com o Ré natural, é a cor do modo. Há um acorde napolitano (Sol♭maj9) e cadências por Dó7.
- **Andamento e compasso:** 64 bpm, 4/4. As semicolcheias ímpares atrasam 0,055 tempo, uma proporção de 61:39, um suingue leve. O piano toca 18 ms atrás do pulso, um "laid-back" de fim de noite.
- **Forma:** 24 compassos (90 s), três seções de 8 compassos.
  - **A (1-8):** piano elétrico, pad e pulso. O piano deixa escapar fragmentos da futura melodia (Dó-Mi♭-Fá no compasso 5, Ré-Dó no 7).
  - **A' (9-16):** a palheta entra com duas frases curtas.
  - **B (17-24):** ponte em Lá♭maj9 → Ré♭maj9(♯11) → Si♭m9 → Mi♭13, a palheta chega ao ponto alto, e os compassos 23-24 descem por Ré♭6/9 até um C7sus4(9) que não resolve.
- **Harmonia:** cada acorde dura um ou dois compassos.
  - A: Fm9 Fm9 | B♭9 B♭9 | D♭maj9 D♭maj9 | C7sus4(9) C7(♭9)
  - A': Fm9 Fm9 | B♭9 B♭13 | G♭maj9 G♭maj9 | Gm7♭5 C7(♭9♭13)
  - B: A♭maj9 A♭maj9 | D♭maj9(♯11) D♭maj9(♯11) | B♭m9 E♭13 | D♭6/9 C7sus4(9)

  As vozes do piano andam por grau conjunto. No D♭6/9 o voicing é em quartas (Fá-Si♭-Mi♭-Lá♭). O baixo desce Mi♭ → Ré♭ → Dó → Fá na volta. O Fm9 é antecipado no tempo 4½ do compasso 24 e soa através da costura.
- **O contracanto da palheta** toca quatro frases curtas (28 notas, cerca de 9 compassos em 24), separadas por um a três compassos de silêncio:
  - compassos 9-11, pergunta: Dó Mi♭ Fá | Mi♭ Dó Si♭ | Ré. O Ré natural sobre o B♭9 fica no ar.
  - compasso 12: o piano responde com Fá-Ré.
  - compassos 13-15, resposta descendente sobre o napolitano: Ré♭ Fá Mi♭ | Ré♭ Si♭ Lá♭ | Sol.
  - compassos 18-21, ponto alto: sobe até o Sol5, a ♯11 sobre Ré♭, e desce até o Ré♭5 do Si♭m9.
  - compasso 24 → 1: Fá Sol Si♭ sobre o C7sus4, e o Si♭ resolve no Lá♭ do Fm9 depois da volta.

  O "suspiro" Lá♭ → Sol do fim da resposta é o mesmo gesto da frase que atravessa a costura.
- **Instrumentos:**
  - **Piano elétrico FM:** portadora 1:1 com índice alto no ataque (0,6 + 1,8 × velocidade, decaindo em 0,3 s), que dá o "bark" que cresce com a dinâmica, sobre um índice sustentado mais baixo. Tem também um "tine" inarmônico de 3,98× (140 ms) e um toque de 7,13× (60 ms). Os acordes são arpejados de 12 a 28 ms, com saturação assimétrica, compressor suave (2,5:1) e auto-pan lento.
  - **Pad de fita:** três osciladores com espectro de dente de serra, limitados em banda, desafinados e abertos no estéreo, com fases de Schroeder (o mesmo timbre sem picos). O fundamental é atenuado e há passa-altas em 160 Hz. As duas vozes ficam sempre abaixo do piano, sem uníssono com ele. O passa-baixa abre de 1,1 a 3,3 kHz com a intensidade da seção, e vozes repetidas ficam ligadas entre acordes.
  - **Pulso "lub-dub":** seno grave com 2º e 3º harmônicos nos tempos 1 e 3, como uma batida de coração, com notas de aproximação em A'.
  - **Palheta (clarone abafado):** harmônicos ímpares fortes e pares fracos.
    - Glissando de 10 ms só nas notas ligadas; nas destacadas, a nota anterior se apaga antes, como a língua.
    - Leve "messa di voce" nas notas longas e vibrato que só chega depois do ataque.
    - Passa-baixa de 2 polos que abre com a dinâmica (600 + 1600 × amplitude, em Hz) e formante fixo em 1,4 kHz.
    - Sopro discreto. Fica uns 5 LU abaixo do piano.
  - **Textura (-37 LUFS na mixagem, audível nos compassos mais vazios):** chiado de fita, estalos de vinil raros (cerca de 0,3 por segundo em cada canal, filtrados entre 0,7 e 3,6 kHz) e o tremor de 24 quadros por segundo de um projetor. O projetor aparece só nos compassos 11-15, no silêncio entre as duas frases da palheta, longe da costura.
  - **Afinação:** tudo passa pelo wow/flutter de fita.
- **Espaço:** eco de fita pingue-pongue (colcheia pontuada / semínima, realimentação filtrada, saturada e modulada pelo wow) e uma sala média (FDN de 8 linhas, RT60 de 2,3 s, largura total).
- **Equalização:**
  - corte de 5 dB em 260 Hz e de 1,5 dB em 650 Hz, contra o som "de caixa";
  - prateleira de +4 dB a partir de 2 kHz e +3 dB em 3,2 kHz, para presença;
  - aplicada a cada instrumento antes do seu aparador de picos, o que dá o mesmo resultado tonal de equalizar a soma.
- **Dinâmica:** a intensidade cresce de A (cerca de -14 LUFS de curto prazo) até B (pico de -10,8 no compasso 19) e recua no compasso 23. Os compassos 2, 6 e 10 respiram mais baixo.
- **Por quê:** a curadoria de cinema pede o calor analógico do piano elétrico e da fita, uma harmonia de "noir" que se move devagar, uma melodia que aparece, conversa, some e volta, e um pulso de coração em vez de bateria.

## Peça 2 — Veil

*Mínima, enigmática, estratégica: motivos exatos numa grade, espaço e uma tensão que nunca se resolve com doçura.*

- **Tonalidade:** Ré lídio (Ré Mi Fá♯ **Sol♯** Lá Si Dó♯), harmonia quartal. Na seção III aparece um trecho em tons inteiros (Dó Ré Mi Fá♯ Sol♯ Lá♯) sobre Dó e Si♭. A 4ª aumentada (Sol♯) é o "véu": aparece sozinha no compasso 4 e fica suspensa no fim, até o Lá do recomeço.
- **Andamento e compasso:** 90 bpm, 5/4 (10 colcheias por compasso), sem suingue. Os ataques são quantizados com variação de menos de 1 ms, e o motivo agrupa as colcheias em 3+2+3+2.
- **Motivo e transformações:** M = Lá4 Ré5 Mi5 Si4 (+5 +2 -5 semitons: quarta, segunda, quarta descendente, uma figura simétrica). As entradas não caem todas no tempo 1: atravessam a barra, entram em stretto e têm comprimentos diferentes.
  - **I grade (1-6):**
    - M entra na 6ª colcheia do compasso 1;
    - o Sol♯ fica isolado no compasso 4;
    - a inversão diatônica vem só com 3 notas (Lá Mi Ré); a 4ª nota é o próprio Sol♯, que já tinha soado antes.
  - **II rotação (7-12):**
    - M transposto, em que a quarta vira trítono, com o Lá deslocado uma 8ª abaixo (Ré5 Sol♯5 Lá4 Mi5);
    - as cordas respondem com a inversão no grave (Lá Mi Ré Sol♯), um compasso e uma colcheia depois. É uma resposta, não um cânone;
    - em cima dessa resposta, os sinos tocam o retrógrado (Si Mi Ré Lá, o Ré uma 8ª abaixo) em stretto, alternando ataque por ataque com as cordas;
    - seguem M aumentado nas cordas graves (o Mi uma 8ª abaixo) e dois pontos agudos isolados;
    - os planos quartais do pad sobem (Mi-Lá-Ré → Fá♯-Si-Mi → Sol♯-Dó♯-Fá♯), e a partir do compasso 9 o drone ganha um Mi3, em quintas empilhadas.
  - **III tensão (13-18):**
    - M em tons inteiros (+4 +2 -4) entra antes da barra, na 8ª colcheia do compasso 12;
    - segue a aumentação, depois a inversão em tons inteiros no pico, que se estende em terças maiores (Mi Sol♯ Dó Mi Sol♯) num 3+3+3 contra o ostinato;
    - as cordas fazem um ostinato de colcheias agrupado 3+3+2+2, cuja sequência de alturas gira um passo por compasso contra os acentos;
    - o drone desce Ré → Dó → Si♭, o pad forma acordes aumentados e uma nota alta de vidro (Fá♯5) cresce.
  - **IV dissolução (19-24):** o retrógrado da inversão volta ao lídio, as cordas deixam dois pares de notas, e por fim só resta um Sol♯ suspenso sobre ar e drone.
- **Densidade (ataques da partitura por segundo):** 0,5 em I, 0,95 em II, 2,6 em III e 0,45 em IV.
- **Instrumentos:**
  - **Sinos de vidro:** parciais 1 : 1,0014 : 3,99 : 9,87, como uma barra afinada com um gêmeo levemente desafinado que cintila.
    - Cada nota desvia até 0,3% nessas razões, com semente fixa.
    - Os parciais agudos crescem com a velocidade, e o ataque de baqueta macia tem um toque de 3 ms de ruído em 2,5 kHz, uns 28 dB abaixo.
    - A posição no estéreo segue a altura, um mapeamento geométrico.
    - A velocidade segue a curva de tensão (× 0,67 a 1,04).
  - **Corda dedilhada:** Karplus-Strong com afinação fracionária e excitação de ruído de semente fixa.
  - **Drones aditivos:** batimento de 0,1 Hz entre gêmeos que respira sem cancelar no centro. Cada parcial tem sua curva de ganho de ±3 dB, com 1, 2, 3 e 4 ciclos por loop, e o timbre muda devagar. Um "arco" de ruído passa por ressonadores no 2º parcial de cada nota, cerca de 30 dB abaixo do drone pelo projeto do filtro, com pressão que varia 3 vezes por loop.
  - **Pad de vidro, como um vidro friccionado:** os parciais altos "falam" depois do fundamental, e cada parcial respira no seu ritmo (2 a 5 ciclos por loop, ±3-4 dB).
  - **Ar:** ruído periódico por três ressonadores que seguem a harmonia, com glissando nas fronteiras das seções. O componente agudo foi atenuado e há um passa-baixa em 6 kHz, para soar como ar e não como chiado.
- **Espaço:**
  - eco exato de 2 colcheias à esquerda e 5 colcheias à direita; os ecos caem sobre as notas seguintes do motivo e formam pequenos agregados (segundas, terças, quintas);
  - um salão grande e escuro (FDN, RT60 de 5 s, pré-atraso de 45 ms);
  - estéreo mais aberto (S/M -8,8 dB).
- **Curva de tensão:** um ciclo por loop. Sobe de I a III e cai em IV, e controla a velocidade dos sinos, o brilho do pad e do drone e o nível do ar e do pad.
- **Dinâmica:** a loudness de curto prazo vai de cerca de -16 em I a -10 no pico (compassos 17-18). O LRA é de 5,8 LU.
- **Por quê:** a identidade geométrica do jogo pede intervalos "de régua" (quartas, quintas, segundas, trítono), um motivo que é girado, espelhado, deslocado e esticado como uma peça num tabuleiro, silêncio como parte da forma e uma tensão sem acorde de resolução.

## O que torna as duas peças distintas

| | Filmes HD Online Grátis | Veil |
| --- | --- | --- |
| centro e modo | Fá menor / dórico | Ré lídio + tons inteiros |
| linguagem harmônica | acordes de 9ª/13ª, cadências por V7 e napolitano, um V suspenso na volta | quartas empilhadas, pedais, acordes aumentados, sem cadência |
| andamento / compasso | 64 bpm, 4/4 com suingue 61:39 | 90 bpm, 5/4 reto (3+2+3+2) |
| ritmo | comping sincopado, antecipações, pulso de coração nos tempos 1 e 3 | eventos isolados numa grade exata, ostinato só na seção III |
| densidade ao longo do loop | constante (1,0-1,4 ataques/s por seção) | rarefeita → densa → rarefeita (0,45-2,6/s) |
| timbres | piano elétrico FM, pad de fita, palheta, sub grave, fita/vinil | sinos de vidro, corda dedilhada, drones e pad aditivos que evoluem, ar ressonante |
| espaço | sala média, eco de fita pingue-pongue | salão grande, eco geométrico de 2 e 5 colcheias |
| forma | A A' B (canção) com uma melodia em quatro frases | I-II-III-IV (arco de tensão sobre um motivo) |
| dinâmica | LRA 3,0 LU | LRA 5,8 LU |

Medidas de `analyze.mjs` no MP3 decodificado:

- correlação entre os perfis de classes de altura: -0,49. O perfil de Filmes é dominado por Dó Fá Sol Sol♯ Lá♯; o de Veil, por Lá Ré Mi Sol♯ Lá♯;
- ataques detectados por segundo: 3,7 contra 1,7. O fluxo espectral tem um gate: um piso fixo 40 dB abaixo da raia mais forte do trecho, para que o chiado e os estalos não contem. Sem o gate, Filmes daria 6,5;
- ataques da partitura por segundo: 1,22 contra 1,13. A média é parecida, mas a distribuição é oposta, como mostra a tabela;
- candidatos de andamento por autocorrelação dos ataques:
  - Filmes: 125-133 bpm, as colcheias do 64;
  - Veil: 60 bpm (o agrupamento de 3 colcheias = 1 s) e 89,6 bpm (o andamento escrito);
- correlação L/R: 0,82 contra 0,77.

Nenhuma das duas é variação da outra por andamento, altura ou volume. Os perfis de banda larga se parecem (correlação 0,97; 0,85 em 1/3 de oitava) porque as duas ficam dentro do som escuro, de médio-grave, das outras trilhas do site.

## Cuidados de síntese

- **Ataques e finais:** toda nota tem ataque de no mínimo 3 ms e termina com uma soltura cossenoidal até zero, sem cliques. As caudas dos sinos vão até cerca de 52 dB abaixo do ataque antes da soltura (41 dB no Sol♯ mais longo, limitado a 24 s).
- **Osciladores:**
  - os de forma de onda rica são tabelas limitadas em banda (com sigma de Lanczos) escolhidas pela altura, sem aliasing;
  - o pad de fita usa fases de Schroeder, e os aditivos começam com fases espalhadas, para baixar o fator de crista;
  - os osciladores aditivos e dos sinos são recorrências (rotação complexa); as notas longas são renormalizadas a cada 1,5 s.
- **Saturação:** suave (tanh). Em Filmes ela é parte do som de fita, também no master.
- **Estéreo:** a largura vem de gêmeos desafinados, de ecos, da reverb e de pan por altura, não de pan aleatório.
- **Reverb:** algorítmica, sem convolução: pré-atraso, quatro difusores passa-tudo e FDN de 8 linhas com matriz de Householder e amortecimento.
- **Dinâmica, em três etapas:**
  - um aparador de picos por instrumento (piano, sinos, cordas), com 5 ms de antecipação, depois da equalização;
  - saturação tanh no master;
  - um limitador circular com 10 ms de antecipação e 0,6 s de recuperação. Ele reduz no máximo 0,76 dB em Filmes (acima de 0,5 dB em 1,4% do tempo) e 1,38 dB em Veil (2,5% do tempo, no pico da seção III).
- **Agudos:** nenhum agudo áspero. Acima de 10 kHz a energia fica 51 dB (Filmes) e 57 dB (Veil) abaixo do total.

## Segunda revisão: o que mudou e por quê

Uma crítica da primeira versão apontou problemas musicais. Foi aplicado:

- **Filmes:**
  - a palheta deixou de ser uma melodia contínua: eram 46 notas e uma frase de 41 s; agora são quatro frases curtas com silêncio entre elas, glissando só nas ligaduras, filtro de 2 polos, formante e volume menor;
  - o piano ficou mais brilhante;
  - o pad saiu do registro do piano;
  - a equalização tira o som "de caixa" e dá presença: 1/3 de oitava em 2,5 kHz foi de -32,6 para -26,3 dB, e o brilho mediano de 775 para 1 212 Hz;
  - os acordes cheios do clímax ficaram 12% mais leves;
  - a volta deixou de ser uma cadência V7(♭9) → i com +3,3 LU;
  - a textura ficou audível, sem anunciar a costura;
  - o estéreo ficou um pouco mais largo: a correlação L/R foi de 0,87 para 0,82.
- **Veil:**
  - as entradas do motivo saíram do relógio: deslocadas, em stretto, com 3 a 6 notas e deslocamentos de 8ª em II, com uma entrada a menos em I e outra em IV;
  - a dinâmica segue a tensão: o LRA foi de 3,8 para 5,8 LU, e o salto de +3,1 LU na volta virou -0,9 LU;
  - o eco da esquerda passou de 3 para 2 colcheias;
  - drone, pad e sinos ganharam timbres que mudam.
- **Análise:** o fluxo de ataques ganhou um gate de nível, a costura ganhou o teste fino de 3 ms com uma regra mais estrita, e entraram a varredura de cliques, a loudness por compasso e a medida de alto-falante pequeno.

Onde a solução final difere do que foi sugerido:

- **Loudness-alvo:** -12,5 LUFS, e não -12,8. Com -12,8, o MP3 decodificado ficaria cerca de 1,03 LU abaixo da referência, fora de ±1 LU.
- **Espectro de Filmes:** os alvos de 315 Hz ≤ -10 dB e 4 kHz ≥ -35 dB ficaram em -9,5 e -38,8 dB. O brilho mediano de Filmes (1 212 Hz) já passa o da referência (854 Hz). O que faltaria em 3-5 kHz viria sobretudo do chiado e dos ataques do piano, e o valor relativo em 315 Hz é puxado para cima porque Filmes tem bem menos sub-grave que `project.mp3`, cuja energia se concentra em 63-100 Hz.
- **Limitação em Filmes:** além de aliviar os acordes e usar 10 ms de antecipação com 0,6 s de recuperação, a saturação de fita do master subiu. Os picos que sobravam eram somas coincidentes de piano, pulso e pad nos tempos 1, e não picos de um instrumento só. A saturação os arredonda sem bombear o pad e a reverb.
- **Gate dos ataques:** usa um piso fixo para o trecho inteiro. Um piso que acompanhasse cada quadro subiria e desceria com o próprio ruído do ar de Veil e criaria ataques falsos.
- **Abertura de Veil:** em vez de deslocar a rotação do compasso 3, ela foi retirada. Quem saiu do tempo 1 foi a primeira entrada de M, que era a que caía exatamente na costura.

## Proveniência e autoria

Estas são composições originais feitas para a Olwtelet Productions e sintetizadas inteiramente por `scripts/audio/compose.mjs`, a partir das partituras escritas como dados no próprio código. Não usam amostras, gravações, soundfonts, presets nem qualquer material de filmes, jogos, outros sites ou bibliotecas. Nada é baixado: só módulos nativos do Node e o Playwright já presente no repositório, usado apenas para medir. A geração é determinística: as mesmas entradas produzem os mesmos WAV.

Os arquivos `public/assets/sounds/projects/*.mp3` e este gerador estão cobertos pela `LICENSE` do repositório, como os demais materiais próprios da Olwtelet Productions.
