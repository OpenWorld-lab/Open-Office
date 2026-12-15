# 010 — Testes

- **Rust:** `cargo test` para banco, migrations, busca, backup, lembretes e comandos. Cada teste usa um banco temporário.
- **Interface:** Vitest para componentes e lógica (Markdown, Kanban, datas).
- **Ponta a ponta:** Playwright contra o app rodando (abrir launcher, criar nota, criar tarefa, buscar, backup e restaurar).
- **CI:** GitHub Actions roda tudo em Windows, Linux e macOS a cada push e pull request. A release só sai com tudo verde.
- **Sem rastros:** testes nunca usam a pasta de dados real; usam `OPEN_OFFICE_HOME` apontando para uma pasta temporária.