# Open Office

Pacote de produtividade para desktop da Open World: ultraleve, local-first, sem conta, sem telemetria e sem servidor próprio. Um programa Tauri 2 (núcleo em Rust, interface SolidJS + TypeScript) com várias janelas: o launcher e um app por janela. A v0.1 traz o launcher, o open-notes e o open-tasks.

## Fonte da verdade

As especificações em `./specs/` mandam em tudo. Código e documentação saem delas; se algo divergir, a especificação vence (ou é atualizada primeiro).

@specs/INDEX.md
@specs/PLAN.md
@specs/001-visao-geral.md
@specs/002-arquitetura.md
@specs/003-stack.md
@specs/004-identidade-visual.md
@specs/005-dados-e-backup.md
@specs/006-launcher.md
@specs/007-open-notes.md
@specs/008-open-tasks.md
@specs/009-atualizacao-e-release.md
@specs/010-testes.md
@specs/011-apps-futuros.md
@specs/012-open-calendar.md
@specs/013-open-word.md
@specs/014-open-excel.md
@specs/015-open-slides.md

## Regras

- Decisões já tomadas estão em `CHANGELOG.md`: leia antes de sugerir mudanças, para não repetir discussões.
- Problemas achados viram um arquivo em `./tasks/`; ao concluir, ignorar, anotar no CHANGELOG ou levar para as specs, apague o arquivo.
- Documentação de usuário, administrador e programador fica em `./docs/` e é gerada a partir das specs.
- Banco: definições e migrations em `./database/sqlite/`. Mensageria em `./eventbus/<sistema>` e cache em `./cache/<sistema>`, se um dia existirem.
- App que expuser API HTTP ganha `openapis.yml` ao lado.
- Visual sempre do Open-Build; textos em PT-BR claro e direto.
- Nunca citar concorrentes na interface, no README ou no site.
- Testes nunca tocam a pasta de dados real: use `OPEN_OFFICE_HOME` numa pasta temporária.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.