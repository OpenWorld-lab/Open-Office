# 009 — Atualização e versões

- **Versões:** push na `main` com o CI verde publica uma versão nova (sobe o último número, como no Open-LLMs). Tag `v*` enviada à mão vira a versão com aquele número.
- **Arquivos da release:** instalador do Windows (.msi e .exe), Linux (AppImage e .deb), macOS (.dmg, Intel e Apple Silicon), e o `latest.json` do updater.
- **Atualização:** o app confere a última versão ao abrir (no máximo uma vez a cada 6 horas), baixa em segundo plano e aplica ao reabrir. Atualizações são assinadas com a chave do updater do Tauri (a chave privada fica nos segredos do GitHub).
- **Sem atualização automática:** a variável `OPEN_OFFICE_NO_UPDATE=1` desliga (para testes).