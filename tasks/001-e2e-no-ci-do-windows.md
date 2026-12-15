# Ponta a ponta não conecta no CI do Windows

**O que acontece:** no GitHub Actions (`windows-latest`), o app abre e fica rodando, mas o WebView2 não abre a porta de depuração pedida por `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`; o `e2e/app.e2e.mjs` desiste depois de 2 minutos. No Windows 11 local, o mesmo teste passa 9 de 9.

**Por enquanto:** o passo está com `continue-on-error` no `ci.yml`, e o teste roda local antes de cada versão (`npx tauri build --debug --no-bundle && npm run e2e`).

**Ideias para investigar:**
- se a sessão do runner deixa o WebView2 criar a janela (listar processos `msedgewebview2.exe` e o `json/version` da porta);
- passar a porta pelo próprio Tauri (`additionalBrowserArgs` iguais em todas as janelas, para todas dividirem o mesmo ambiente do WebView2), ligado só por uma variável de teste;
- usar `tauri-driver` (WebDriver) no lugar da porta de depuração.

**Pronto quando:** o passo roda verde no CI sem `continue-on-error`.