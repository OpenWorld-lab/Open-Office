# 014 — open-excel

Planilhas em arquivos `.xlsx` e `.csv` no computador, com motor de fórmulas próprio (em português), formatação e gráficos básicos.

## Arquivos

- Igual ao Open Word ([013](013-open-word.md)): abre e salva `.xlsx` e `.csv` em qualquer pasta, salva sozinho 1 segundo depois da última mudança, gravação segura (temporário + troca), cópia `nome (original).xlsx` antes de sobrescrever pela primeira vez um arquivo de outro programa, planilha nova vira rascunho em `rascunhos-planilhas/`, recentes no app e no launcher (tabela `arquivos_recentes`).
- **Fidelidade:** o `.xlsx` salvo leva a planilha inteira do Open Excel numa parte própria (`openoffice/planilha.json`, com a impressão digital das folhas). Reabrir esse arquivo não perde nada. Arquivo de outro programa (ou mexido nele) é convertido: valores, fórmulas, abas, larguras, negrito/itálico/sublinhado, cores, alinhamento e formato de número entram; gráficos, mesclagens, filtros e macros ficam de fora (a tela avisa).
- **.csv:** abre com `;`, `,` ou tabulação (descobre sozinho) e números no formato brasileiro ou americano. Salva com `;`, vírgula decimal e UTF-8 com BOM (abre certo no Excel em português). Salvar em `.csv` guarda só a aba atual e só valores; a tela avisa.

## Planilha

- Até 100.000 linhas e 702 colunas (A até ZZ) por aba. Várias abas: nova, renomear (clique duplo), apagar.
- **Digitar:** número no formato brasileiro (`1.234,5`), porcentagem (`10%`), moeda (`R$ 10`), data (`15/12/2026`), `VERDADEIRO`/`FALSO`, texto, ou fórmula começando com `=`.
- **Formatação por célula:** negrito, itálico, sublinhado, cor do texto, cor de fundo, alinhamento, quebra de texto, bordas, formato de número (Geral, Número, Moeda, Porcentagem, Data, Texto) e casas decimais.
- **Edição:** seleção com mouse e teclado, `Enter`/`Tab`/setas, `F2` edita, `Delete` limpa, copiar/recortar/colar (fórmulas se ajustam ao lugar novo; colar de fora entra como valores), desfazer/refazer (`Ctrl+Z`/`Ctrl+Y`, últimas 100 mudanças), inserir e apagar linhas e colunas (fórmulas se ajustam), largura de coluna arrastando o cabeçalho, AutoSoma.
- **Barra de fórmulas** com o nome da célula e o conteúdo em português.

## Fórmulas (`src-tauri/src/calc/`)

- Escritas em português (`=SE(A1>10;"alto";"baixo")`, `;` entre argumentos, vírgula decimal) e guardadas no padrão do `.xlsx` (`=IF(A1>10,"alto","baixo")`).
- Operadores `+ - * / ^ & = <> < > <= >= %`, referências `A1`, `$A$1`, intervalos `A1:B5`, colunas e linhas inteiras (`A:A`, `1:1`), outras abas (`Vendas!A1`, `'Minha aba'!A1:B2`).
- Erros em português: `#DIV/0!`, `#VALOR!`, `#REF!`, `#NOME?`, `#N/D`, `#NÚM!` e referência circular (`#CIRC!` na tela).
- Funções: SOMA, MÉDIA, MÍNIMO, MÁXIMO, CONT.NÚM, CONT.VALORES, CONTAR.VAZIO, SE, SEERRO, E, OU, NÃO, ARRED, ARREDONDAR.PARA.CIMA, ARREDONDAR.PARA.BAIXO, INT, ABS, RAIZ, POTÊNCIA, MOD, MULT, SOMASE, CONT.SE, MÉDIASE, SOMASES, CONT.SES, PROCV, PROCH, ÍNDICE, CORRESP, PROCX, CONCATENAR, CONCAT, ESQUERDA, DIREITA, EXT.TEXTO, NÚM.CARACT, MAIÚSCULA, MINÚSCULA, PRI.MAIÚSCULA, ARRUMAR, TEXTO, VALOR, HOJE, AGORA, DATA, ANO, MÊS, DIA, DIA.DA.SEMANA, MED, DESVPAD, PI, ALEATÓRIO.
- Recalcula tudo depois de cada mudança (planilhas pequenas e médias); referência circular vira erro em vez de travar.

## Gráficos

- Colunas, barras, linhas e pizza, a partir da seleção (primeira coluna ou linha vira rótulos; a primeira linha com texto vira nomes das séries).
- Ficam flutuando sobre a aba; dá para mover, mudar o tamanho, trocar o tipo, o título e apagar. Acompanham os dados.
- Vão para o `.xlsx` como gráficos de verdade.

## Classificar, realçar e congelar (v0.6)

- **Classificar A→Z / Z→A** pela coluna da célula ativa. Com uma célula só selecionada, vale o bloco de dados em volta dela. A primeira linha fica parada quando parece cabeçalho (só textos, com número na linha de baixo). Vazios vão sempre para o fim; fórmulas acompanham a linha e se ajustam.
- **Realçar células (formatação condicional):** regras por aba sobre uma área: maior que, menor que, entre, igual a, texto que contém, valores repetidos. Cada regra tem cor de fundo e de texto; a primeira que bate ganha. Vão para o `.xlsx` como formatação condicional de verdade.
- **Congelar painéis:** primeira linha, primeira coluna ou acima e à esquerda da célula ativa. Vai para o `.xlsx` como painel congelado.
- Regras e painéis congelados de arquivos de outros programas ainda não são lidos (só os do próprio Open Excel, pela cópia exata).

## Filtro (v0.7)

- **Filtro:** liga num bloco com títulos na primeira linha (uma célula só vale o bloco em volta). Cada título ganha um ▾ com a lista dos valores diferentes da coluna (com busca e "(Vazias)"). As linhas desmarcadas somem da grade, e o número delas pula.
- Mais de uma coluna filtrada: a linha só aparece se passar em todas. **▽** de novo tira o filtro.
- A grade agora desenha as linhas pela posição real (pulando as escondidas). As setas, o Enter e o clique também pulam as escondidas.
- No `.xlsx` vira `autoFilter` com a lista de valores de cada coluna, e as linhas escondidas vão marcadas como escondidas.
- O filtro não acompanha linhas inseridas ou apagadas acima dele; fica para depois.
