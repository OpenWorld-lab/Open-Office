# Guia de uso

O Open Office é um programa só, com várias janelas: o **launcher** e uma janela para cada app. Tudo fica no seu computador: não tem conta, não precisa de internet e nada é enviado para fora.

## Launcher

![Launcher com a busca aberta](imagens/launcher-busca.png)

- **Apps:** clique no card para abrir. Os que ainda não existem aparecem com "Em breve".
- **Recentes:** as últimas 10 notas e listas que você abriu. Clique para voltar direto nelas.
- **Busca global:** `Ctrl+K` (no Mac, `⌘K`). Procura em notas e tarefas, sem ligar para acentos e pelo começo das palavras: "orcam" acha "orçamento". Clique no resultado para abrir no app certo. `Esc` limpa.
- **Configurações** (engrenagem): tema (igual ao sistema, escuro ou claro), backup e restauração, ficar na bandeja ao fechar, pasta de dados e versão.

## Open Notes

![Open Notes](imagens/notes.png)

- **Escrever:** a primeira linha da nota vira o título. O texto é Markdown: títulos (`#`), **negrito** (`Ctrl+B`), *itálico* (`Ctrl+I`), listas, caixas de tarefa (`- [ ]`), citações (`>`), código, tabelas e links aparecem formatados enquanto você escreve. A marcação só aparece na linha onde está o cursor.
- **Salvar:** é automático, meio segundo depois de parar de digitar. Não existe botão salvar.
- **Imagens:** cole (`Ctrl+V`) ou arraste uma imagem para dentro da nota.
- **Organizar:** pastas e subpastas na lateral (passe o mouse para criar subpasta, renomear, exportar ou apagar), alfinete para fixar no topo e etiquetas embaixo do título.
- **Buscar:** `Ctrl+F` busca na lista de notas.
- **Histórico:** o relógio no topo mostra versões antigas da nota (uma a cada 10 minutos de edição, até 50). Restaurar uma versão guarda a de agora no histórico, então dá para voltar atrás.
- **Lixeira:** nota apagada fica na lixeira por 30 dias. Logo depois de apagar aparece "Desfazer".
- **Exportar e importar:** uma nota ou uma pasta inteira para `.md`, com as imagens junto. "Importar .md" traz arquivos Markdown de volta.
- **Atalhos:** `Ctrl+N` nova nota, `Ctrl+F` buscar, `Ctrl+B` negrito, `Ctrl+I` itálico.

## Open Tasks

![Open Tasks com o detalhe de uma tarefa](imagens/tasks.png)

- **Hoje:** junta sozinha as tarefas com prazo para hoje e as atrasadas (em vermelho).
- **Listas:** crie quantas quiser. `Ctrl+N` vai direto para "Adicionar tarefa". Arraste para mudar a ordem.
- **Concluir:** clique na bolinha. A cor da bolinha é a prioridade (azul baixa, laranja média, vermelha alta). Logo depois aparece "Desfazer".
- **Detalhe da tarefa** (clique no título):
  - prazo, com hora ou sem;
  - lembrete;
  - repetição (todo dia, toda semana, todo mês ou a cada N dias);
  - prioridade, etiquetas, subtarefas e notas.
- **Repetição:** concluir uma tarefa que repete não some com ela: ela pula para a próxima data e as subtarefas voltam a ficar por fazer.
- **Quadro:** em cada lista, troque "Lista" por "Quadro".
  - Arraste os cartões entre as colunas; levar para a última coluna conclui.
  - Crie, renomeie (duplo clique no nome) e apague colunas.

![Quadro Kanban](imagens/tasks-quadro.png)

### Lembretes

![Janela de lembrete](imagens/lembrete.png)

Na hora do lembrete chega a notificação do sistema e abre uma janelinha no canto da tela com:
- **Concluir**;
- **Adiar 10 min**;
- **Abrir** a tarefa;
- **✕** para dispensar.

Para os lembretes chegarem com as janelas fechadas, deixe ligada a opção "Continuar rodando na bandeja" (vem ligada). O ícone do Open Office fica perto do relógio; clique nele para abrir o launcher, ou use o menu dele para sair de vez.
## Open Calendar

![Open Calendar na semana](imagens/calendar.png)

- **Visões:** Mês, Semana e Dia (atalhos `M`, `S`, `D`). `T` volta para hoje e as setas andam para os lados.
- **Criar:**
  - `Ctrl+N` ou "Novo evento";
  - na Semana e no Dia, arraste num horário vazio;
  - no Mês, clique no espaço vazio de um dia.
- **Mover:** arraste o evento para outro horário ou dia. Arrastar a borda de baixo muda o fim.
- **Evento:** título, agenda, dia inteiro ou com horário, repetição, lembrete, local e notas.
  - A repetição pode ser todo dia, toda semana escolhendo os dias, todo mês, todo ano ou a cada N, e terminar numa data ou depois de N vezes.
  - Mudar ou apagar um evento que repete pergunta "Só este", "Este e os seguintes" ou "Todos".
- **Agendas:** cada uma tem sua cor. Marque ou desmarque para mostrar ou esconder. Passe o mouse para exportar `.ics` ou apagar.
- **Assinar por link:** cole o link `.ics` ou `webcal://` de um calendário (feriados, agenda do trabalho). Ele atualiza ao abrir e a cada 6 horas e é só para ler. Se não conseguir atualizar, a agenda mostra um "!".
- **Importar .ics:** traz um arquivo de outro programa de agenda como uma agenda nova.
- **Tarefas:** as tarefas do Open Tasks com prazo aparecem no dia. A bolinha conclui; o nome abre a tarefa. Desmarque "Tarefas do Open Tasks" para esconder.
- **Lembretes:** na hora, chega a notificação do sistema e o evento aparece na janelinha de lembretes com "Adiar 10 min", "Abrir" e "Dispensar".

![Novo evento que repete toda semana](imagens/calendar-evento.png)

## Open Word

![Open Word com um relatório](imagens/word.png)

- **Arquivos de verdade:** o Open Word abre e salva arquivos `.docx` e `.md` em qualquer pasta, que também abrem em outros editores de texto.
- **Salvar:** é automático, 1 segundo depois de parar de digitar. `Ctrl+S` salva na hora e "Salvar como" (`Ctrl+Shift+S`) muda o arquivo ou o formato.
- **Documento novo** (`Ctrl+N`): fica como rascunho dentro do Open Office até você escolher onde salvar. Os rascunhos aparecem na tela inicial.
- **Arquivos de outros programas:** textos, títulos, listas, tabelas e imagens entram; fontes, cores e alinhamento podem mudar. Na primeira vez que salva, o original fica guardado ao lado, como `nome (original).docx`. Os arquivos salvos pelo Open Word reabrem sem perder nada.
- **Página A4:** você vê as folhas como vão sair impressas. `Ctrl+Enter` força uma nova página.
- **Formatação:**
  - estilos (Normal, Título 1 a 3, Citação), fonte, tamanho, negrito, itálico, sublinhado, tachado, cor e marca-texto;
  - alinhamento e listas (com marcador, numeradas e de tarefas);
  - link, imagem (inserir, colar ou arrastar), tabela (com botões para linhas, colunas e cabeçalho) e limpar formatação.
- **PDF** (`Ctrl+P`): gerado pelo próprio Open Office, em A4, com as mesmas fontes.
- **Zoom** de 50% a 200% na barra de baixo, que também mostra páginas, palavras e se está salvo.
- **Markdown:** ao salvar em `.md`, as imagens vão para a pasta `nome_imagens/`. Se o documento tiver cor, alinhamento, fonte ou sublinhado, o app avisa que isso se perde.

![PDF exportado](imagens/word-pdf.png)

- **Sumário:** ☰ põe um sumário com os títulos do documento, que se atualiza sozinho.
- **Nota de rodapé:** ¹ põe uma nota no ponto do cursor. Com a nota selecionada, o mesmo botão muda o texto dela.
- **Comentário:** selecione um trecho e clique em 💬. Os comentários ficam no painel à direita; **Resolver** tira o comentário.
- **Cabeçalho e rodapé:** ▤ abre a janela para escrever o cabeçalho e o rodapé e ligar o número da página. Eles aparecem em todas as folhas.
- **Espaçamento entre linhas:** a lista **↕** muda o espaço entre as linhas do parágrafo.
- **Sobrescrito e subscrito:** **x²** (Ctrl+.) e **x₂** (Ctrl+,), para coisas como m² e H₂O.
## Open Excel

![Open Excel com um orçamento e um gráfico](imagens/excel.png)

- **Arquivos de verdade:** abre e salva `.xlsx` e `.csv` em qualquer pasta. Tudo é salvo sozinho, um segundo depois de cada mudança. Planilha nova vira rascunho até você clicar em **Salvar**.
- **Digitar:** clique numa célula e escreva. **Enter** desce, **Tab** vai para a direita, **F2** edita o que já tem, **Delete** apaga. Números (`1.234,50`), moeda (`R$ 10`), porcentagem (`10%`) e datas (`25/12/2026`) são reconhecidos.
- **Fórmulas em português:** começam com `=` e usam `;` entre os argumentos, como `=SOMA(B2:B5)`, `=SE(A1>10;"alto";"baixo")`, `=PROCV(...)`, `=MÉDIA(...)`. Enquanto escreve, clique numa célula para pôr a referência. O botão **Σ** faz a soma da coluna sozinho. Erros também vêm em português: `#DIV/0!`, `#VALOR!`, `#REF!`, `#NOME?`.
- **Formatar:** negrito, itálico, sublinhado, cor do texto e do fundo, alinhamento, quebra de texto, bordas, formato do número (Geral, Número, Moeda, Porcentagem, Data, Texto) e casas decimais. Número que não cabe aparece como `###`: arraste a borda do título da coluna para alargar.
- **Linhas e colunas:** clique com o botão direito no número da linha ou na letra da coluna para inserir ou apagar. As fórmulas se ajustam.
- **Copiar e colar:** **Ctrl+C**, **Ctrl+X** e **Ctrl+V** funcionam dentro da planilha (as fórmulas acompanham) e com outros programas. **Ctrl+Z** desfaz até 100 passos.
- **Abas:** o **+** no rodapé cria uma aba; clique duas vezes no nome para renomear.
- **Gráficos:** selecione os dados com os títulos e escolha **Gráfico…** (colunas, barras, linhas ou pizza). Arraste pela barra de cima para mover e pelo canto para mudar o tamanho. O gráfico vai junto no `.xlsx`.
- **Arquivos de outros programas:** valores, fórmulas, abas, formatação e larguras entram. Gráficos, filtros e macros feitos em outros programas ficam de fora; na primeira vez que salvar, o original fica guardado ao lado como `nome (original).xlsx`.
- **`.csv`:** guarda só a aba atual e só os valores, separados por `;`, como o Brasil usa.

- **Classificar:** clique numa célula da coluna e use **A↓Z** ou **Z↓A**. O bloco de dados inteiro é classificado e a linha de títulos fica parada.
- **Realçar células:** selecione as células e clique em **◐**: escolha a regra (maior que, menor que, entre, igual a, texto que contém ou valores repetidos) e a cor.
- **Congelar:** **Congelar…** deixa a primeira linha, a primeira coluna ou tudo acima e à esquerda da célula parado enquanto você rola.
- **Filtro:** clique numa célula do bloco e em **▽**. Cada título ganha um **▾**: desmarque o que não quer ver e clique em **OK**. **Limpar filtro** mostra a coluna inteira de novo; **▽** tira o filtro.
## Open Slides

![Open Slides](imagens/slides.png)

O Open Slides trabalha direto com arquivos `.pptx` no seu computador.

- **Começar:** escolha um tema (Claro, Papel, Noite, Oceano, Floresta ou Código) ou **Abrir .pptx**. Uma apresentação nova vira rascunho até você clicar em **Salvar** e escolher onde guardar.
- **Salva sozinho:** um segundo depois de cada mudança. Com um arquivo aberto, grava no próprio `.pptx`.
- **Arquivo de outro programa:** textos, imagens, formas e anotações entram; uma faixa avisa o que ficou de fora. Na primeira vez que salvar, o original fica guardado ao lado, como `Nome (original).pptx`.
- **Slides:** **+ Slide** escolhe o layout (título, título e conteúdo, duas colunas, seção, só título, em branco). Na lista à esquerda, arraste para mudar a ordem; ⧉ duplica e a lixeira apaga.
- **Caixas:** clique para selecionar, arraste para mover e puxe os quadradinhos para mudar o tamanho (com Shift a imagem mantém a proporção). Clique duas vezes num texto para escrever. **T** cria uma caixa de texto, **▣** põe uma imagem (ou cole com Ctrl+V) e **Forma** desenha retângulo, elipse, seta ou linha.
- **Formatar uma palavra só:** com a caixa aberta, selecione as palavras e use N, I, S ou a cor (ou Ctrl+B, Ctrl+I, Ctrl+U). Sem nada selecionado, vale para a caixa toda.- **Girar:** arraste a bolinha acima da caixa selecionada (com Shift, de 15 em 15 graus) ou escreva os graus no campo ⟳.
- **Guias:** ao arrastar, a caixa encaixa no centro e nas bordas do slide e das outras caixas; segure Alt para soltar livre.
- **Tabelas:** **Tabela** escolhe o tamanho. Clique duas vezes para escrever nas células; a barra ganha botões para pôr ou tirar linhas e colunas e ligar o cabeçalho.- **Formatação:** vale para a caixa inteira: fonte, tamanho, negrito, itálico, sublinhado, cor, alinhamento, marcadores e fundo.
- **Tema e fundo:** sem nada selecionado, a barra troca o layout do slide, o tema da apresentação, a cor de fundo do slide e a transição.
- **Animações:** com uma caixa selecionada, **Animação** escolhe como ela entra (aparecer, esmaecer, subir ou zoom). Cada caixa animada entra num clique, na ordem do slide.
- **Anotações:** o campo embaixo do slide guarda o que você quer lembrar de falar.
- **Apresentar:** **▶ Apresentar** (ou F5) abre em tela cheia do começo; Shift+F5 começa no slide atual. Avance com clique, → ou espaço; volte com ←. **B** escurece a tela e **Esc** sai.
- **Modo apresentador:** você vê o slide atual, o próximo, as anotações, o cronômetro e a hora; a plateia vê só o slide no outro monitor. Sem segundo monitor, serve para ensaiar.
- **PDF:** **PDF** (ou Ctrl+P) gera um slide por página.

| Atalho | O que faz |
| --- | --- |
| Ctrl+S / Ctrl+Shift+S | Salvar / Salvar como |
| Ctrl+O | Abrir |
| Ctrl+M | Novo slide |
| Ctrl+D | Duplicar a caixa |
| Delete | Apagar a caixa |
| Setas | Mover a caixa (com Shift, 10 em 10) |
| Enter ou F2 | Escrever na caixa |
| Ctrl+Z / Ctrl+Y | Desfazer / refazer |
## Open Mail

- **Ligar a conta:** abra o Open Mail, clique em **Adicionar conta** e escreva seu nome, e-mail e senha. Muitos provedores pedem uma **senha de app** (criada nas configurações de segurança da conta) e que o acesso por IMAP esteja ligado. Se o app não achar os servidores sozinho, abra **Servidores** e preencha.
- A senha fica no cofre do sistema, não no banco do Open Office.
- **Ler:** clique na mensagem. Imagens de fora não carregam, para ninguém saber que você abriu. Clique num anexo para salvar.
- **Responder:** Responder, Todos ou Encaminhar. **Ctrl+Enter** envia.
- **Organizar:** estrela, marcar como não lida, **Mover para…** e a lixeira (tecla Delete).
- **Atualizar:** o app busca mensagens novas sozinho a cada 3 minutos; o botão ⟳ (ou F5) busca na hora.
- Mais de uma conta: use o **+** embaixo da lista de pastas.

## Open Teams

- **Conta:** o Open Teams usa a rede aberta Matrix. Se ainda não tem conta, clique em **Criar uma de graça** (abre o navegador), depois volte e entre com servidor, usuário e senha.
- **Conversar:** **+ Conversa** para falar com uma pessoa (endereço no formato `@nome:servidor`), **+ Canal** para um grupo. Os dois nascem cifrados: só quem está neles lê.
- **Mandar:** Enter envia; Shift+Enter quebra a linha; 📎 manda arquivos. Clique numa imagem ou arquivo recebido para salvar.
- **Convites** aparecem no topo da lista; aceite ou recuse.
- **Mensagens antigas trancadas:** num computador novo, mensagens cifradas de antes aparecem com cadeado. Use 🔑 **Chave de recuperação** (criada no app em que você ligou o backup das chaves).
- **Sair da conta** (⎋) apaga a cópia das conversas deste computador.
- **Chamadas:** numa conversa com uma pessoa, 📞 liga só com voz e 🎥 com vídeo. Quando alguém liga, a tela mostra **Atender** ou **Recusar** (numa chamada de vídeo dá para atender só com voz). Durante a chamada: 🎤 microfone, 📷 câmera e ✕ desligar. Na primeira vez o sistema pede permissão para o microfone e a câmera.
- **Chamada em grupo:** num canal, 📞 (voz) ou 🎥 (vídeo) começa a chamada do canal, até 6 pessoas. Quem estiver no canal vê a faixa **Chamada em grupo** e clica em **Entrar**. O ✕ sai da chamada.
