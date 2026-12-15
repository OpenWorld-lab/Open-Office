# 005 — Dados, backup e restauração

- **Banco:** um SQLite (`open-office.db`) na pasta de dados, em modo WAL. Esquema e migrations em [../database/sqlite/](../database/sqlite/). Cada migration roda uma vez, numa transação, e o número aplicado fica em `PRAGMA user_version`.
- **Anexos** (imagens das notas): arquivos em `anexos/`, com nome pelo hash do conteúdo.
- **Busca:** índice FTS5 sobre títulos e textos de notas e tarefas.
- **Formatos abertos:** cada nota exporta para `.md` (com os anexos ao lado); listas de tarefas exportam e importam `.md` com checkboxes.

## Backup

- **Automático:** uma vez por dia, na primeira abertura do dia, copia o banco com a API de backup do SQLite para `backups/AAAA-MM-DD.db` e guarda os 7 últimos.
- **Manual:** em Configurações, "Fazer backup agora" (salva onde o usuário escolher) e "Restaurar" (escolhe um arquivo; antes de restaurar, salva um backup do estado atual).
- **Sincronizar entre aparelhos:** não há serviço; a pasta de dados pode ser sincronizada pelo usuário (Syncthing, pasta de nuvem pessoal). O app avisa para não abrir o mesmo banco em dois PCs ao mesmo tempo.