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