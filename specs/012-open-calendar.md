# 012 — open-calendar

Agenda local com lembretes, tarefas do Open Tasks no calendário e arquivos `.ics`. Esquema em [../database/sqlite/004-calendario.sql](../database/sqlite/004-calendario.sql).

## Agendas

- **Agendas:** cada uma tem nome, cor e pode ser escondida. Vem uma: "Pessoal".
- **Assinaturas:** agenda que vem de um link `.ics` (`https://` ou `webcal://`), só para ler.
  - O app baixa ao abrir o Calendar e a cada 6 horas enquanto ele estiver aberto; dá para atualizar à mão.
  - Se der erro (sem internet, link quebrado), mantém os eventos que já tinha e mostra o erro na agenda.
  - Limites: 10 MB por arquivo, 20 segundos de espera, só `http`/`https`.
- **Tarefas:** as tarefas abertas do Open Tasks com prazo aparecem no dia do prazo (na hora, se tiver hora), com a bolinha de concluir. Clicar abre a tarefa no Open Tasks. Dá para esconder como uma agenda.

## Evento

- Título, agenda, início e fim (ou dia inteiro), local, notas, lembrete (nenhum, na hora, ou 5, 10, 15, 30 minutos, 1 hora, 1 dia antes) e repetição.
- **Repetição:** todo dia, toda semana (escolhendo os dias), todo mês, todo ano ou a cada N dias/semanas; termina nunca, numa data ou depois de N vezes. Guardada como `RRULE` do iCalendar.
- **Mudar ou apagar um evento que repete** pergunta: "Só este", "Este e os seguintes" ou "Todos".
  - Só este: a ocorrência vira um evento próprio ligado ao original (ou entra nas exceções, ao apagar).
  - Este e os seguintes: a regra antiga termina antes dessa data e nasce outra a partir dela.
- Horários ficam no fuso do computador. Eventos de dia inteiro guardam a meia-noite local do primeiro dia e a do dia depois do último.

## Telas

- **Mês, Semana e Dia**, com "Hoje" e setas para andar. Atalhos: `M`, `S`, `D`, `T` (hoje), setas para os lados.
- **Lateral:** mini-calendário do mês, lista de agendas (cor, mostrar/esconder, nova agenda, assinar por link, importar/exportar `.ics`) e os próximos 7 dias.
- **Criar:** clicar num dia (Mês) ou arrastar num horário (Semana e Dia) abre o evento novo com aquele horário. `Ctrl+N` cria às próximas horas cheias.
- **Mover:** arrastar o evento para outro horário ou dia (Semana e Dia), ou para outro dia (Mês). Arrastar a borda de baixo muda o fim.
- Eventos de assinaturas e tarefas não são arrastados.

## Lembretes

Na hora, chega a notificação do sistema e o evento aparece na mesma janelinha de lembretes das tarefas, com **Adiar 10 min**, **Abrir** e **Dispensar**. Cada ocorrência avisa uma vez.

## .ics

- **Exportar:** uma agenda vira um `.ics` com os eventos, as regras de repetição e as exceções.
- **Importar:** um `.ics` vira uma agenda nova (com o nome do calendário do arquivo, ou do arquivo). Entende `DTSTART`/`DTEND` com data, UTC ou `TZID`, `DURATION`, `RRULE`, `EXDATE`, `RECURRENCE-ID` e ignora eventos cancelados.

## Busca

Eventos entram na busca global (título, local e notas); o resultado abre o Calendar no dia do evento.