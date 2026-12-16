# Guia de programação

Leia antes o [AGENTS.md](../AGENTS.md) e as [specs](../specs/INDEX.md). As specs são a fonte da verdade; decisões já tomadas estão no [CHANGELOG](../CHANGELOG.md).

## Estrutura

```
src-tauri/src/
  lib.rs        comandos do Tauri, janelas, bandeja, lembretes, arranque
  db.rs         abre o SQLite e aplica as migrations de database/sqlite/
  launcher.rs   recentes, busca global (FTS5), configurações
  notes.rs      open-notes: pastas, notas, versões, lixeira, anexos, .md
  tasks.rs      open-tasks: listas, tarefas, Kanban, repetição, lembretes, .md
  calendar.rs   open-calendar: agendas, eventos, RRULE, lembretes, .ics, assinaturas
  word.rs       open-word: ler e gravar arquivos com segurança, rascunhos, recentes de arquivos
  excel.rs      open-excel: a planilha aberta fica no núcleo; comandos excel_*
  lib.rs        open-slides: só arquivo, recentes, rascunhos e a janela da plateia (slides_*)
  calc/         motor da planilha: endereco, formula (ler/escrever, pt <-> xlsx, ajustar refs),
                funcoes (56 funções), pasta (células, estilos, cálculo, desfazer), arquivo (.xlsx/.csv)
  backup.rs     backup diário/manual e restauração
  atualizar.rs  updater (liga só quando src-tauri/updater.pub tem a chave)
ui/src/
  launcher/  notes/  tasks/  calendar/  word/  excel/  slides/  kit/ (tokens do Open-Build, tema, ícones)
  word/converter.ts   documento <-> .docx (docx + mammoth), .md e PDF (pdfmake)
  word/pagina.ts      conta da folha A4: onde cada bloco cai
  excel/Grade.tsx     grade virtual: só desenha as células à vista e pede ao núcleo a janela visível
  excel/Graficos.tsx  gráficos flutuantes com Chart.js
  slides/modelo.ts    apresentação, slides, layouts e temas (coordenadas em 960×540)
  slides/pptx.ts      .pptx: grava com pptxgenjs e enxerta transições e animações no XML; lê de volta com DOMParser
  slides/Vista.tsx    desenha um slide (edição, miniaturas e apresentação usam o mesmo)
  slides/Apresentar.tsx  tela cheia e modo apresentador; slides/Plateia.tsx é a janela do outro monitor
database/sqlite/  migrations numeradas (001, 002, 003…)
e2e/              teste de ponta a ponta contra o app de verdade
```

A interface fala com o núcleo só por comandos do Tauri (`invoke`); não há API HTTP. Cada app abre na sua janela (`abrir_app`). Mudanças em tarefas avisam as janelas pelo evento `tarefas-mudaram`.

## Rodar

Precisa de Rust estável e Node 22 ou mais novo (no Linux, também `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev` e `patchelf`).

```
npm ci
npm run tauri dev
```

Para não mexer nos seus dados de verdade, rode com outra pasta: `OPEN_OFFICE_HOME=/tmp/oo npm run tauri dev`.

## Testar

| Comando | O que testa |
|---|---|
| `cargo test --manifest-path src-tauri/Cargo.toml` | Núcleo: banco, migrations, busca, notas, tarefas, repetição, lembretes, backup |
| `npm test` | Lógica da interface (Vitest) |
| `npx tauri build --debug --no-bundle && npm run e2e` | Ponta a ponta no app de verdade (Windows): abre o launcher, cria nota, busca, cria tarefa, lembrete, recentes, backup |

Os testes nunca usam a pasta de dados real. O CI roda tudo a cada push no Windows, no Linux e no Mac; o de ponta a ponta roda no Windows.

## Banco de dados

Migration nova vira um arquivo `database/sqlite/NNN-nome.sql` e uma linha em `MIGRATIONS` (`src-tauri/src/db.rs`). Cada uma roda uma vez, numa transação, e o número aplicado fica em `PRAGMA user_version`. Nunca edite uma migration que já saiu numa versão.

## Publicar uma versão

É automático: cada push na `main` publica uma versão nova, subindo o último número (v0.1.0 → v0.1.1). O workflow `release` testa, gera os instaladores e o `latest.json` e publica. Windows e Linux são obrigatórios; o Mac entra quando o GitHub tiver máquina livre.

- Mudanças só em `*.md`, `docs/`, `specs/`, `tasks/` e `e2e/` não geram versão.
- Para pular de número (ex.: v0.2.0), mude a versão em `src-tauri/tauri.conf.json` no mesmo push: se for maior que a última tag, vale ela.
- Antes de enviar mudanças no app, rode o ponta a ponta local (`npx tauri build --debug --no-bundle && npm run e2e`), porque ele ainda não roda no CI (ver `tasks/001`).

### Chave do updater

As atualizações automáticas só ligam com uma chave de assinatura:
1. `npx tauri signer generate -w ~/.tauri/open-office.key` cria a chave.
2. A chave pública vai em `src-tauri/updater.pub`.
3. A privada vai no segredo `TAURI_SIGNING_PRIVATE_KEY` do repositório (e a senha, se tiver, em `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`).

Sem a chave, as versões saem normalmente, só sem atualização automática.