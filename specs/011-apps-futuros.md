# 011 — Apps futuros

Cada um ganha a sua própria especificação antes de começar. Aqui fica só o rumo.

- **open-word:** editor de textos com tabelas e imagens; abre e salva `.docx` e `.md`, exporta `.pdf`.
- **open-excel:** grade virtualizada, motor de fórmulas (crate própria em `src-tauri/src/calc/`), `.xlsx` e `.csv`.
- **open-slides:** editor visual em canvas, temas, exporta `.pptx` e `.pdf`.
- **open-calendar:** agenda local com alertas nativos, importa e exporta `.ics`.
- **open-mail:** cliente IMAP/SMTP; a senha fica no cofre do sistema (Credential Manager, Keychain, Secret Service), o cache no SQLite.
- **open-teams:** chat criptografado, arquivos e chamadas; descoberta na rede local por mDNS e conexão direta por WebRTC usando só servidores STUN públicos.
- **IA local (v0.2):** resumir e reescrever notas usando o Open-LLMs instalado, pela API local dele (formato OpenAI). Opcional: sem o Open-LLMs, os botões não aparecem.