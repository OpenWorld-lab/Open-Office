# 003 — Tecnologias

| Parte | Escolha |
| --- | --- |
| Janela e núcleo | Tauri 2, Rust estável (edição 2021) |
| Interface | SolidJS + TypeScript (modo estrito) + Vite |
| Banco | SQLite via `rusqlite` (com `bundled` e FTS5) |
| Markdown | `markdown-it` na interface; editor CodeMirror 6 com prévia ao vivo |
| Notificações | plugin de notificação do Tauri |
| Atualização | plugin updater do Tauri, assinado, lendo as releases do GitHub |
| Testes | `cargo test`, Vitest, Playwright ([010](010-testes.md)) |
| Sistemas | Windows 10+, Linux (AppImage e .deb), macOS 12+ (Intel e Apple Silicon) |
| Desenvolvimento | local no Windows; Linux e Mac validados no GitHub Actions. Sem Docker (app de desktop) |
| Licença | MIT ou Apache 2.0, à escolha |
| Repositório | público, `OpenWorld-lab/Open-Office`, branch `main` |