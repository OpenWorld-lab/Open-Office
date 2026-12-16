# 015 — Open Slides

Apresentações em arquivos `.pptx` no PC, com layouts, caixas livres, temas, transições, animações, modo apresentação e PDF.

## Arquivos

- Abre e salva `.pptx` em qualquer pasta. Salva sozinho 1 s depois de cada mudança, como o Open Word (specs/013).
- Apresentação nova é rascunho em `rascunhos-slides/` até o primeiro **Salvar**. Recentes com app `open-slides`.
- O `.pptx` salvo leva a apresentação exata em `openslides/apresentacao.json`, com a impressão digital (SHA-256) dos `ppt/slides/slide*.xml`. Se bater, reabre igual; se outro programa mexeu, converte.
- `.pptx` de outro programa: entram textos (com tamanho, cor, negrito, itálico, alinhamento e marcadores), imagens, retângulos e elipses com preenchimento, fundo de cor e anotações. Posições herdadas do layout são buscadas no layout. Aviso: "Este arquivo veio de outro programa…"; na primeira gravação o original fica como `nome (original).pptx`.
- PDF: um slide por página (720 × 405 pt), com as fontes do app.

## Slide

- Tamanho 16:9, coordenadas em 960 × 540 (1 unidade = 1 px a 96 dpi = 9525 EMU).
- Layouts: Título, Título e conteúdo, Duas colunas, Só título, Título e imagem, Em branco. Trocar o layout reposiciona as caixas do layout e mantém o texto.
- Elementos: texto, imagem, forma (retângulo, retângulo arredondado, elipse, seta, linha). Mover, redimensionar (8 alças), apagar, duplicar, trazer para frente / mandar para trás, setas movem 1 (Shift: 10).
- Texto: formatação da caixa inteira (fonte, tamanho, cor, negrito, itálico, sublinhado, alinhamento, marcadores, alinhamento vertical) — decisão: por caixa, não por palavra.
- Fundo do slide: cor do tema ou cor própria. Anotações do apresentador por slide.
- Lista de slides à esquerda: adicionar, duplicar, apagar, arrastar para reordenar.
- Desfazer/refazer 100 passos.

## Temas

6 temas (cores de fundo, texto, destaque e fontes de título/corpo). O tema vale para a apresentação inteira; elementos com cor própria mantêm a cor.

## Transições e animações

- Transição por slide: Nenhuma, Esmaecer, Empurrar, Cobrir, Zoom. Vai para o `.pptx` (`p:transition`).
- Animação de entrada por elemento, uma por clique, na ordem dos elementos: Nenhuma, Aparecer, Esmaecer, Subir, Zoom. Vai para o `.pptx` (`p:timing`).

## Apresentar

- **Apresentar** (F5): tela cheia; avança com →, ↓, espaço, Enter, PageDown ou clique; volta com ←, ↑, PageUp; Esc sai; B escurece a tela.
- **Modo apresentador**: na janela do app, slide atual, próximo, anotações, cronômetro e número; a plateia vê em tela cheia no outro monitor (janela `open-slides-plateia`, sincronizada por evento). Sem segundo monitor, o modo apresentador serve para ensaiar.

## Girar, guias e tabelas (v0.6)

- **Girar:** qualquer caixa gira pela bolinha acima da seleção (com Shift, de 15 em 15 graus) ou pelo campo de graus. Vai para o `.pptx` (`rot`) e volta ao abrir arquivos de outros programas. O PDF ainda sai sem giro.
- **Guias de alinhamento:** ao arrastar, a caixa encaixa (até 6 px na tela) nas bordas e no centro do slide e das outras caixas, e uma linha rosa mostra onde. Alt desliga o encaixe.
- **Tabelas:** elemento novo com células de texto, primeira linha como cabeçalho (cor de destaque do tema), tamanho da letra, linhas e colunas a mais ou a menos. Clique duas vezes para escrever nas células. Vão para o `.pptx` como tabela de verdade e são lidas de arquivos de outros programas.

## Formatação por palavra (v0.7)

- A caixa de texto continua com o estilo da caixa inteira e ganha `trechos`: pedaços (posições de letra) com negrito, itálico, sublinhado ou cor próprios.
- Com um pedaço selecionado na caixa aberta, N, I, S, Ctrl+B/I/U e a cor valem só para ele. Sem seleção, valem para a caixa toda e tiram os trechos daquela propriedade.
- O editor da caixa passou a ser um texto rico (contenteditable): mostra a formatação enquanto se escreve. Colar entra como texto simples.
- Vai para o `.pptx` como pedaços (`a:r`) com formatação própria, e é lida de volta de arquivos de outros programas. Também sai no PDF.
