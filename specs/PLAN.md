# Plano de implementação

## Fase 0 — Base
- Projeto Tauri 2 + SolidJS + Vite; tokens do Open-Build em `ui/src/kit/`.
- SQLite com migrations ([../database/sqlite/](../database/sqlite/)), pasta de dados e `OPEN_OFFICE_HOME`.
- CI com `cargo test`, Vitest e build nos 3 sistemas.

## Fase 1 — Launcher (v0.1)
- Grade de apps, recentes, configurações com tema ([006](006-launcher.md)).
- Busca global com FTS5.

## Fase 2 — open-notes (v0.1)
- Pastas, lista, editor com prévia ao vivo, salvamento automático ([007](007-open-notes.md)).
- Imagens, histórico, lixeira, exportar/importar.

## Fase 3 — open-tasks (v0.1)
- Listas, "Hoje", tarefa completa, Kanban ([008](008-open-tasks.md)).
- Lembretes e repetição; bandeja.

## Fase 4 — Backup e release (v0.1)
- Backup diário e manual, restauração ([005](005-dados-e-backup.md)).
- Updater assinado e release automática ([009](009-atualizacao-e-release.md)).
- Playwright de ponta a ponta; capturas de qualidade; docs em `./docs`; página no site da Open World.

## Depois da v0.1
- open-calendar ([012](012-open-calendar.md)): adiantado, antes da IA local, por decisão do dono do projeto.
- IA local nas notas.
- Em seguida, na ordem: open-word, open-excel, open-slides, open-mail, open-teams ([011](011-apps-futuros.md)).