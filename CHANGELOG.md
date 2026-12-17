# Registro de decisões


## Revisão no padrão Open Build (v0.12.2)

- O seu vídeo aparece de verdade no seu quadro da chamada em grupo (a correção da v0.12.1 não pegava).
- O app abre no tema escuro, como manda o padrão Open World; claro e "igual ao sistema" continuam nas Configurações.
- Cores e pesos de fonte soltos trocados pelos tokens do padrão em todos os apps.
- Janela estreita: o Open Mail mantém pastas, lista e leitura lado a lado; o prazo do Open Tasks cabe numa linha; no Open Word a busca e os comentários não cobrem mais a barra nem a página.
- Nova seção Licenças nas Configurações, com os projetos abertos que o Open Office usa.
- Prints do README refeitos no tema escuro.

## Correção na chamada em grupo (v0.12.1)

- O seu próprio vídeo agora aparece no seu quadro durante a chamada em grupo (antes ficavam só as iniciais).
## Chamadas em grupo no Open Teams (v0.12.0)

- Chamadas de voz e vídeo em grupo nos canais, até 6 pessoas, com faixa de "chamada em andamento" e grade de vídeos.
- Decisão: malha (cada um liga direto para cada outro) sobre o padrão `m.call.*`, sem servidor de mídia; presença por eventos `org.openworld.call.member`. Chamadas em grupo com outros apps Matrix (LiveKit) ficam para depois.
- Testado com três pessoas e conexões WebRTC de verdade.
## Chamadas no Open Teams (v0.11.0)

- Chamadas de voz e vídeo entre duas pessoas nas conversas diretas: tocar, atender (com ou sem vídeo), recusar, microfone, câmera, desligar.
- Decisão: padrão de chamadas 1:1 do Matrix (`m.call.*` versão 1) com WebRTC do próprio WebView, usando o TURN do servidor Matrix; conversa com outros apps Matrix que usam esse padrão. Chamadas em grupo (MatrixRTC) ficam para depois.
- Testado de ponta a ponta com câmera e microfone de mentira e conexão WebRTC de verdade entre duas janelas.
## Open Teams (v0.10.0)

- Novo app: Open Teams, conversas e canais pela rede aberta Matrix, cifrados de ponta a ponta: convites, conversas diretas, arquivos e imagens, não lidas, chave de recuperação.
- Decisão: Matrix no lugar da rede local (mDNS + WebRTC) planejada antes, para funcionar pela internet e falar com outros apps Matrix. Chamadas de voz e vídeo ficam para a próxima fase.
- Decisão: usar a biblioteca oficial `matrix-sdk`; para caber, o SQLite do projeto subiu para `rusqlite` 0.41.
- Correção: as janelas do Open Mail e do Open Teams não tinham permissão para diálogos e eventos.
## Open Mail (v0.9.0)

- Novo app: Open Mail, para uma conta que já existe (IMAP e SMTP). Pastas, leitura, responder, responder a todos, encaminhar, anexos, estrela, mover, lixeira, busca e várias contas.
- A senha vai para o cofre do sistema; as mensagens ficam numa cópia local no banco.
- Imagens de fora das mensagens não carregam e o HTML abre sem scripts.
- Decisão: login por senha de app nesta versão; OAuth fica para depois. O Open Teams vem em seguida.
## Rodada 3 de recursos (v0.8.0)

- Excel: mesclar células (botão ⊞, Ctrl+Z desfaz) e altura de linha arrastando o número da linha; os dois vão e voltam no .xlsx.
- Word: localizar e substituir (Ctrl+F, Ctrl+H), ignorando maiúsculas e acentos se quiser; aumentar e diminuir recuo do parágrafo (vai para o .docx e o PDF).
- Slides: alinhar a caixa no slide (esquerda, centro, direita, topo, meio, embaixo) e copiar formatação de uma caixa para outra (🖌).
- Testes automáticos abrem as janelas fora da tela.
## 2026-12-15 — Decisões iniciais

- **Tecnologia:** Tauri 2 + Rust no núcleo e SolidJS + TypeScript + Vite na interface. Rust puro (egui) e Electron foram descartados: egui dá trabalho demais para editor rico e planilha; Electron é pesado demais.
- **Empacotamento:** um programa só, com várias janelas (launcher + uma janela por app), e não um programa por app.
- **Primeira versão (v0.1):** launcher, open-notes e open-tasks. Word e Excel ficam para depois por causa dos formatos .docx/.xlsx.
- **Sistemas:** Windows, Linux e macOS desde a v0.1. Desenvolvimento local no Windows; Linux e Mac validados no CI. Sem Docker.
- **Dados:** SQLite único com FTS5, mais exportar/importar em Markdown (e .ics na agenda). Backup automático diário (7 últimos) e manual, com restauração.
- **Login:** nenhum. O Mail vai guardar a senha do e-mail no cofre do sistema; o Teams usa chave do aparelho.
- **Notes:** Markdown com prévia ao vivo (CodeMirror 6), e não blocos estilo Notion.
- **Tasks:** listas com prazo, prioridade, lembrete e repetição, mais quadro Kanban.
- **IA local:** fica para a v0.2, via Open-LLMs.
- **Atualização:** automática pelo updater do Tauri, assinada, a partir das releases do GitHub.
- **Testes:** cargo test, Vitest e Playwright, no GitHub Actions nos 3 sistemas.
- **Trabalho:** uma sessão fazendo o código em sequência; agentes em paralelo só para revisão e testes.
- **Licença:** MIT ou Apache 2.0, à escolha. **Repositório:** público desde já.
- **Documentação:** Markdown em `./docs` e uma página do Open Office no site da Open World.
- **API:** não há API HTTP (a interface fala com o núcleo por comandos do Tauri), então não há `openapis.yml` por enquanto.
- **Nome:** mantido "Open Office" por decisão do dono do projeto, ciente do risco de confusão com a marca Apache OpenOffice.
- **Ícones:** `brand/icons/*.png` gerados com IA no estilo fluido de 2025, com a inicial do nome do app numa placa (O, W, E, S, N, ✓, C, M, T). Letras e desenhos copiados de outros programas foram recusados para não violar marcas.

## 2026-12-15 — Open Notes (Fase 2)

- **Título da nota:** é a primeira linha com texto (sem `#`); não há campo de título separado.
- **Histórico:** cada versão guarda o estado *anterior* a uma mudança, no máximo uma a cada 10 minutos, até 50. Restaurar uma versão guarda o texto atual antes, então dá para desfazer.
- **Prévia ao vivo:** a marcação aparece só na linha do cursor enquanto o editor tem foco; nota aberta sem foco (e na lixeira) aparece toda formatada.
- **Apagar pasta:** apaga as subpastas e manda as notas delas para a lixeira (restauradas, voltam sem pasta).
- **Imagens:** só imagens (png, jpg, gif, webp, bmp, avif, svg) entram em `anexos/`, com nome pelo hash; o app só libera essa pasta para a janela ler.

## 2026-12-15 — Open Tasks (Fase 3)

- **Lembretes:** o plugin de notificação do Tauri não tem botões no Windows nem no Linux. Por isso, além da notificação do sistema, abre uma janelinha do próprio app no canto da tela, sempre por cima, com Concluir, Adiar 10 min, Abrir e Dispensar. Funciona igual nos 3 sistemas. O app confere os lembretes a cada 15 segundos.
- **Repetição:** concluir uma tarefa que repete não a deixa feita; o prazo (e o lembrete) pulam para a próxima data a partir de hoje, e as subtarefas voltam a ficar por fazer.
- **Kanban:** a última coluna é sempre a de concluídas; coluna nova entra antes dela; o quadro precisa de pelo menos 2 colunas. Apagar uma coluna manda as tarefas para a primeira.
- **Hoje:** tarefas principais não feitas com prazo até o fim do dia (as atrasadas entram).
- **Prazo:** com ou sem hora; sem hora, guarda a meia-noite local e só atrasa no dia seguinte.
- **Bandeja e instância única:** fechar o launcher deixa o app na bandeja (pode desligar em Configurações); abrir de novo só traz a janela para a frente.
- **Arrastar:** o tratamento de arrastar arquivos do Tauri fica desligado nas janelas dos apps, para o arrastar da página funcionar (tarefas no quadro e imagens nas notas).
- **Apagar tarefa:** é definitivo, com confirmação; não há lixeira de tarefas.

## 2026-12-15 — Backup, atualização e release (Fase 4)

- **Versões por tag, por enquanto:** a release sai quando uma tag `v*` é enviada (ou pelo botão do workflow). Publicar a cada push na `main` (spec 009) fica desligado até a primeira versão ser aprovada pelo dono do projeto.
- **Mac não trava nada:** o GitHub às vezes não tem máquina Mac livre e cancela o trabalho. No CI e na release o Mac roda, mas não bloqueia; Windows e Linux são obrigatórios. O app do Mac ainda não é assinado pela Apple.
- **Updater liga com a chave:** o código do updater já vai no app, mas só liga quando `src-tauri/updater.pub` tem a chave pública e o segredo `TAURI_SIGNING_PRIVATE_KEY` existe no repositório. Sem a chave, as versões saem sem atualização automática.
- **Atualização entra ao fechar:** a versão nova é baixada em segundo plano e instalada quando o app fecha (no Windows, instalador em modo passivo).
- **Backup manual:** salva só o banco (`.db`); as imagens das notas ficam em `anexos/` e precisam ser copiadas à parte. Restaurar guarda antes uma cópia do estado atual e recarrega todas as janelas.
- **Ponta a ponta:** roda no Windows contra o app de verdade, ligando a porta de depuração do WebView2. Diálogos do sistema (salvar, abrir, confirmar) não entram nesse teste; backup e restauração são testados no núcleo.
- **Bug corrigido:** abrir janela a partir de um comando síncrono do Tauri trava o app no Windows; `abrir_app` virou assíncrono. Achado pelo teste de ponta a ponta.
- **Ponta a ponta no CI:** não conecta na máquina Windows do GitHub (tasks/001); o passo não bloqueia e o teste roda local antes de cada versão (passou 9 de 9 antes da v0.1.0).

## 2026-12-15 — v0.1.0 publicada

- Primeira versão pública, com instaladores assinados para o updater: Windows (.exe e .msi) e Linux (.AppImage, .deb e .rpm). O Mac foi cancelado pelo GitHub por falta de máquina e entra quando o trabalho rodar de novo.
- Chave do updater: a privada fica em `~/.tauri/open-office.key` no PC do dono do projeto e no segredo `TAURI_SIGNING_PRIVATE_KEY`; sem ela não dá para publicar atualizações. Guardar uma cópia em lugar seguro.
- Página do Open Office no site da Open World (open-office.html), com cartão na página inicial.

## 2026-12-15 — Versão automática

- Ligada a versão a cada push na `main` (spec 009), a pedido do dono do projeto: sobe o último número; a versão do `tauri.conf.json` vale quando for maior (para pular para v0.2.0 etc.). Mudanças só em documentação, specs, tarefas e e2e não geram versão. Uma execução por vez, para dois pushes não pegarem o mesmo número.

## 2026-12-15 — Open Calendar (v0.2.0)

- **Ordem:** o Calendar veio antes da IA local nas notas, por decisão do dono do projeto (PLAN atualizado).
- **Escopo** (escolhas do dono): visões Mês, Semana e Dia; as tarefas com prazo do Open Tasks aparecem e dá para concluir; assinar calendários por link, só para ler.
- **Repetição** guardada como RRULE do iCalendar e expandida com a crate `rrule` no fuso do computador. "Só este" vira um evento ligado ao original; "Este e os seguintes" fecha a regra antiga com UNTIL e cria outra.
- **Lembretes de eventos:** um aviso por ocorrência, só enquanto o evento não acabou (abrir o app depois de dias não despeja avisos velhos). Usam a mesma janelinha das tarefas, com Adiar 10 min, Abrir e Dispensar.
- **Assinaturas:** baixadas fora do banco, com até 10 MB e 20 segundos de espera. Com erro, os eventos antigos ficam e a agenda mostra o erro. `TZID` desconhecido vira hora local.
- **Semana começa no domingo.**
- **Desenvolvimento em branch:** como cada push na `main` publica uma versão, apps novos são feitos numa branch e entram na `main` prontos e testados.
- **Versão 0.2.0:** app novo sobe o número do meio.

## 2026-12-17 — Open Excel (v0.4.0)

- **Onde calcula:** a planilha inteira fica no núcleo em Rust (`calc/`); a tela pede só as células à vista. Assim 100 mil linhas não pesam na interface.
- **Fórmulas:** o usuário escreve em português (`=SOMA(A1;B1)`, vírgula decimal); por dentro e no `.xlsx` ficam no padrão do Excel (`SUM(A1,B1)`), então o arquivo abre em qualquer planilha. Recálculo completo a cada mudança: simples e rápido o bastante para o tamanho alvo.
- **Arredondamento:** na tela é "meio para cima" (12,5% com 0 casas = 13%), como as planilhas fazem, e não o "meio para o par" do Rust.
- **Fidelidade:** o `.xlsx` salvo leva a planilha exata em `openoffice/planilha.json`, com a impressão digital das folhas. Se outro programa mexer, a cópia é ignorada e o arquivo é lido normalmente (umya-spreadsheet). Gravação com rust_xlsxwriter, que faz gráficos de verdade.
- **CSV:** abre com `;`, `,` ou tab (descobre sozinho); salva com `;`, vírgula decimal e UTF-8 com BOM, que é o que abre certo nas planilhas em português.
- **Número que não cabe:** aparece como `###`, e não cortado, para ninguém ler um valor pela metade.
- **Digitação rápida:** Enter e Tab andam na hora e a gravação entra numa fila; teclas que chegam antes do editor pegar o foco vão para ele mesmo assim.
- **Gancho de teste:** o comando `excel_xlsx_base64` devolve o `.xlsx` sem a janela de salvar; o teste de ponta a ponta usa `excel_salvar_como` direto.

## 2026-12-16 — Open Word (v0.3.0)

- **Escolhas do dono:** arquivos `.docx` no computador (não no banco), folha A4 com quebra de página e PDF gerado pelo app.
- **Editor:** TipTap (ProseMirror). `.docx` é lido com mammoth e gravado com a biblioteca `docx`. PDF com pdfmake, usando as mesmas fontes do editor (Roboto, Roboto Serif e Roboto Mono, licença livre, em WOFF). As bibliotecas pesadas só carregam quando são usadas.
- **Fidelidade:** o `.docx` salvo leva uma cópia exata do documento numa parte própria (`openword/documento.json`, com a impressão digital do `document.xml`). Se o arquivo foi mexido em outro programa, a cópia é ignorada e o `.docx` é convertido.
- **Original guardado:** antes de sobrescrever pela primeira vez um `.docx` de outro programa, salva `nome (original).docx` ao lado.
- **Paginação na tela:** os blocos inteiros vão para a folha seguinte quando não cabem, e o título vai junto com o começo do bloco seguinte. Bloco mais alto que uma folha atravessa a quebra. A quebra de linha do PDF é do pdfmake e pode diferir um pouco da tela.
- **Uma janela, um documento:** abrir outro salva o atual antes. Documentos não entram na busca global (vivem fora do app).
- **Gancho de teste:** com `open-office-e2e=1` no localStorage, a janela do Word expõe `window.__word.pdf(caminho)`, só para o teste de ponta a ponta exportar PDF sem a janela de salvar do sistema.
- **Conferido no Microsoft Word:** um `.docx` salvo pelo Open Word (com a parte extra) abre sem aviso, com páginas, tabela, imagem, lista, alinhamento, cor, tamanho e fonte certos.

## 2026-12-16 — Open Slides (v0.5.0)

- **Arquivos:** `.pptx` no PC, como no Word e no Excel. Sem arquivo, a apresentação vive como rascunho em `rascunhos-slides/`.
- **Tudo na interface:** o modelo, a gravação e a leitura do `.pptx` ficam em TypeScript; o núcleo em Rust só lê e grava arquivos, guarda recentes e rascunhos e abre a janela da plateia.
- **Gravação:** pptxgenjs (MIT) monta o arquivo; transições e animações de entrada são enxertadas depois no XML de cada slide (`p:transition` e `p:timing`), porque a biblioteca não as escreve.
- **Cópia exata:** o arquivo leva a parte `openslides/apresentacao.json` com o hash dos slides. Se ninguém mexeu no arquivo por fora, o app reabre dela, sem perder nada; se mexeram, converte o XML de novo.
- **Arquivo de outro programa:** entram textos (com herança do layout e do mestre), imagens, formas, grupos, fundos e anotações. Imagens EMF/WMF ficam de fora com aviso; qualquer transição vira "Esmaecer". O original é guardado ao lado na primeira vez que salvar.
- **Formatação por caixa, não por palavra:** cada caixa de texto tem um estilo só. Deixa o editor simples; negrito no meio da frase fica para depois.
- **Layouts + caixas livres:** 6 layouts; trocar o layout mantém o texto e o que sobra vira caixa livre.
- **Temas:** 6 temas prontos com as fontes Roboto, Roboto Serif e Roboto Mono, que já vêm com o app.
- **Animações:** só de entrada (aparecer, esmaecer, subir, zoom), uma por clique, na ordem do slide.
- **Modo apresentador:** a plateia vê uma segunda janela, sem bordas e em tela cheia no outro monitor, sincronizada por eventos do Tauri.
- **PDF:** pdfmake, um slide por página (720×405 pt), reaproveitando o gerador do Word.

## 2026-12-16 — Recursos que faltavam no Word, Excel e Slides (v0.6.0)

- **Por rodadas:** o pedido foi chegar perto dos programas de escritório mais usados. Decidido fazer por rodadas, os 3 ou 4 recursos que mais fazem falta em cada app, cada rodada com testes e uma versão nova, em vez de tudo de uma vez.
- **Word:** sumário automático, notas de rodapé e comentários, todos de verdade no `.docx` (conferidos abrindo o arquivo em outro programa de escritório). O sumário do `.docx` é uma lista fixa dos títulos, e não um campo que o outro programa pede para atualizar.
- **Excel:** classificar (com cabeçalho detectado sozinho), formatação condicional (6 tipos de regra) e congelar painéis. **Filtro ficou para a próxima rodada:** a grade supõe linhas da mesma altura, e esconder linhas pede refazer o desenho dela.
- **Slides:** girar caixas, guias de alinhamento com encaixe e tabelas. A formatação ainda é por caixa, não por palavra; fica para a próxima rodada.
- **Pasta de trabalho:** o código saiu de uma pasta temporária, que o Windows limpou no meio do trabalho, para uma pasta permanente.

## 2026-12-16 — Rodada 2: filtro, formatação por palavra e página no Word (v0.7.0)

- **Excel — filtro:** a grade deixou de supor que toda linha está na conta "número × altura" e ganhou um mapa de linhas que pula as escondidas. A altura de cada linha continua a mesma; linhas de alturas diferentes ficam para outra rodada.
- **Slides — formatação por palavra:** o texto continua sendo um texto simples com o estilo da caixa, mais uma lista de trechos com formatação própria. Assim os arquivos antigos abrem iguais, e o PDF e o .pptx só precisam dividir o texto em pedaços. O editor virou contenteditable; colar entra como texto simples, para não trazer formatação estranha de fora.
- **Word:** cabeçalho, rodapé e número da página valem para o documento inteiro (sem primeira página diferente, por enquanto). Espaçamento entre linhas por parágrafo. Sobrescrito e subscrito.
- **v0.6.0:** publicada para Windows e Linux; o Mac ficou sem compilar porque o GitHub não tinha máquina Mac livre no dia.
