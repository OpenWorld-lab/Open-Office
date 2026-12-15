# 002 — Arquitetura

Um programa só, com várias janelas. O launcher é a janela principal e abre cada app na sua própria janela, com o ícone dele. Todos dividem o mesmo núcleo e o mesmo banco.

```
Open-Office/
├── src-tauri/            # núcleo em Rust (Tauri 2)
│   └── src/
│       ├── main.rs       # janelas, menu, bandeja, atualização
│       ├── db/           # SQLite: conexão, migrations (../database/sqlite)
│       ├── notes/        # comandos do open-notes
│       ├── tasks/        # comandos do open-tasks
│       ├── search/       # busca global (FTS5)
│       ├── backup/       # backup diário e restauração
│       └── reminders/    # lembretes -> notificação do sistema
├── ui/                   # interface (SolidJS + TypeScript + Vite)
│   ├── src/launcher/
│   ├── src/notes/
│   ├── src/tasks/
│   └── src/kit/          # peças visuais com os tokens do Open-Build
├── database/sqlite/      # migrations numeradas
├── brand/icons/          # ícones dos apps
├── specs/  docs/  tasks/
```

- **Comunicação interface ↔ núcleo:** comandos do Tauri (`invoke`), tipados dos dois lados. Não há API HTTP; por isso não há `openapis.yml` (ver CHANGELOG). Se um app passar a expor API HTTP, ele ganha o seu `openapis.yml`.
- **Uma instância:** abrir o programa de novo só traz a janela existente para a frente (plugin single-instance).
- **Pasta de dados:** a pasta de dados do app no sistema (`app_data_dir` do Tauri). Contém `open-office.db`, `anexos/` e `backups/`.