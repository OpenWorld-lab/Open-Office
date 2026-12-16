# 013 — open-word

Editor de textos que trabalha com arquivos `.docx` e `.md` no computador, com página A4 e PDF gerado pelo próprio app. Esquema em [../database/sqlite/005-arquivos.sql](../database/sqlite/005-arquivos.sql).

## Arquivos

- **Abrir:** `.docx` e `.md` de qualquer pasta (botão, `Ctrl+O`, recentes do launcher ou do próprio app).
- **Salvar:** o documento salva sozinho no mesmo arquivo 1 segundo depois de parar de digitar. `Ctrl+S` salva na hora. "Salvar como" troca o arquivo ou o formato.
  - A gravação é segura: escreve num arquivo temporário e troca no fim.
  - Antes de sobrescrever um `.docx` que não foi criado pelo Open Word, guarda uma cópia `nome (original).docx` na primeira vez.
- **Documento novo:** vira um rascunho guardado na pasta de dados (`rascunhos/`) até a pessoa escolher onde salvar. Rascunhos aparecem na tela inicial e não se perdem se o app fechar.
- **Recentes:** os últimos 20 arquivos abertos, no Open Word e nos recentes do launcher. Arquivo que sumiu sai da lista ao tentar abrir.
- **Uma janela, um documento por vez:** abrir outro salva o atual antes.

## Fidelidade do .docx

- **Ao salvar**, o Open Word grava um `.docx` normal (abre em qualquer editor) e junta uma cópia exata do documento dele, numa parte própria do pacote, com a impressão digital do `document.xml`.
- **Ao abrir**, se essa cópia existe e o `document.xml` não mudou, usa a cópia: nada se perde. Se o arquivo veio de outro programa (ou foi mexido nele), converte o `.docx`: títulos, negrito, itálico, sublinhado, tachado, listas, tabelas, imagens e links entram; fontes, cores, alinhamento, cabeçalhos e rodapés podem se perder. A tela avisa quando isso acontece.

## Editor

- **Folha A4** (21 × 29,7 cm, margens de 2,5 cm) com quebra de página: cada bloco que não cabe vai para a página seguinte. Bloco mais alto que uma página atravessa a quebra. Quebra de página manual com `Ctrl+Enter`.
- **Texto:** estilos (Normal, Título 1 a 3, Citação), fonte (Sem serifa, Com serifa, Monoespaçada), tamanho, negrito, itálico, sublinhado, tachado, cor do texto, marca-texto, alinhamento (esquerda, centro, direita, justificado), listas com marcador, numeradas e de tarefas, link, limpar formatação.
- **Tabelas:** inserir, adicionar e tirar linhas e colunas, linha de cabeçalho, apagar tabela.
- **Imagens:** inserir por arquivo, colar ou arrastar. Ficam dentro do documento.
- **Barra de baixo:** páginas, palavras, situação do salvamento e zoom (50% a 200%).
- **Atalhos:** os de sempre (`Ctrl+B`, `I`, `U`, `Z`, `Y`, `S`, `O`, `N`, `P` para PDF, `Ctrl+Alt+1..3` para títulos).

## PDF

"Exportar PDF" gera o arquivo dentro do app (A4, as mesmas margens e fontes do editor), igual nos 3 sistemas. A quebra de linha do PDF é calculada pelo gerador e pode ficar levemente diferente da tela.

## .md

Abre Markdown (com tabelas e listas de tarefas) e salva de volta. Ao salvar em `.md`, as imagens vão para uma pasta `nome_imagens/` ao lado do arquivo e o que o Markdown não guarda (cor, alinhamento, fonte, tamanho) se perde; a tela avisa antes de trocar para `.md`.

## Busca

Documentos não entram na busca global nesta versão: eles vivem em arquivos fora do app.

## Sumário, notas de rodapé e comentários (v0.6)

- **Sumário:** bloco que lista os títulos (1 a 3) do documento e se atualiza sozinho. No `.docx` e no PDF sai como lista fixa dos títulos do momento em que salvou; no `.md`, como lista com recuo.
- **Nota de rodapé:** número sobrescrito no texto, numerado na ordem do documento. No `.docx` vira nota de rodapé de verdade (`footnotes.xml`); no PDF, as notas vão para o fim do documento; no `.md`, `[^n]`.
- **Comentário:** marca num trecho, com texto e data. Aparece num painel à direita; **Resolver** tira o comentário. No `.docx` vira comentário de verdade (`comments.xml`); o PDF e o `.md` não levam comentários.

## Cabeçalho, rodapé, espaçamento e sobrescrito (v0.7)

- **Cabeçalho e rodapé:** um texto para todas as folhas, mais o número da página (opcional) no rodapé. Ficam nos atributos do documento (`cabecalho`, `rodape`, `numeroPagina`). Aparecem nas folhas do editor, no PDF (cabeçalho e rodapé do pdfmake) e no `.docx` (cabeçalho e rodapé de verdade, com o campo PAGE).
- **Espaçamento entre linhas:** por parágrafo ou título: normal, 1,0, 1,15, 1,5 ou 2,0. No `.docx` vira `w:spacing w:line` (240 = simples).
- **Sobrescrito e subscrito:** marcas de texto (Ctrl+. e Ctrl+,). No `.docx` vira `w:vertAlign`; no PDF, `sup`/`sub`.
- O `.md` não guarda nenhum desses: o aviso de perda antes de salvar cobre isso.
