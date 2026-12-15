// Ponta a ponta contra o app de verdade (specs/010), no Windows.
// O WebView2 abre a porta de depuração; o Playwright se conecta a ela.
// Uso: npx tauri build --debug --no-bundle && npm run e2e
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exe = process.argv[2] ?? join("src-tauri", "target", "debug", process.platform === "win32" ? "open-office.exe" : "open-office");
const porta = 9333;
const home = mkdtempSync(join(tmpdir(), "open-office-e2e-"));
const resultados = [];
const ok = (nome, cond) => { resultados.push([nome, !!cond]); console.log(`${cond ? "OK     " : "FALHOU "} ${nome}`); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(exe)) { console.error(`não achei ${exe}; rode antes: npx tauri build --debug --no-bundle`); process.exit(2); }

const app = spawn(exe, [], {
  env: { ...process.env, OPEN_OFFICE_HOME: home, OPEN_OFFICE_NO_UPDATE: "1", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta}` },
  stdio: "inherit",
});
let saiu = null;
app.on("exit", (codigo) => { saiu = codigo ?? "sinal"; });

let browser;
try {
  // Máquinas lentas (CI) demoram para abrir o WebView2: espera até 2 minutos.
  for (let i = 0; i < 120 && !browser && saiu === null; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${porta}`); } catch { await esperar(1000); }
  }
  if (saiu !== null) throw new Error(`o app fechou sozinho ao abrir (código ${saiu})`);
  if (!browser) throw new Error("o app não abriu a porta de depuração em 2 minutos");
  const ctx = browser.contexts()[0];
  const janela = async (teste, ms = 20000) => {
    for (let t = 0; t < ms; t += 250) {
      const p = ctx.pages().find((p) => teste(p.url()));
      if (p) return p;
      await esperar(250);
    }
    throw new Error("janela não apareceu");
  };

  // 1. Launcher e backup do dia
  const launcher = await janela((u) => !u.includes("app=") && !u.startsWith("devtools"));
  await launcher.waitForSelector(".grade");
  ok("launcher abre com os apps", (await launcher.locator(".app").count()) === 8);
  await esperar(1500);
  const backups = existsSync(join(home, "backups")) ? readdirSync(join(home, "backups")) : [];
  ok("backup do dia criado ao abrir", backups.some((f) => /^\d{4}-\d{2}-\d{2}\.db$/.test(f)));

  // 2. Open Notes: criar nota, salvar sozinho
  await launcher.click(".app:has-text('Open Notes')");
  const notas = await janela((u) => u.includes("app=open-notes"));
  await notas.waitForSelector(".lateral");
  await notas.keyboard.press("Control+n");
  await notas.waitForSelector(".cm-content");
  await esperar(300);
  await notas.keyboard.type("# Compras do mês\nleite, pão e café");
  await esperar(1500);
  ok("nota salva sozinha e aparece na lista", (await notas.locator(".nota-item").first().innerText()).includes("Compras do mês"));

  // 3. Busca global no launcher acha a nota (sem acento)
  await launcher.bringToFront();
  await launcher.keyboard.press("Control+k");
  await launcher.keyboard.type("cafe");
  await launcher.waitForSelector(".achado", { timeout: 5000 }).catch(() => {});
  ok("busca global acha a nota sem acento", (await launcher.locator(".achado").count()) > 0 && (await launcher.locator(".achado").first().innerText()).includes("Compras do mês"));
  await launcher.keyboard.press("Escape");

  // 4. Open Tasks: tarefa com lembrete e janelinha de lembrete
  await launcher.click(".app:has-text('Open Tasks')");
  const tarefas = await janela((u) => u.includes("app=open-tasks"));
  await tarefas.waitForSelector(".nova-tarefa input");
  await tarefas.fill(".nova-tarefa input", "Pagar a internet");
  await tarefas.keyboard.press("Enter");
  await tarefas.waitForSelector(".tarefa:has-text('Pagar a internet')");
  ok("tarefa criada em Hoje", true);
  await tarefas.click(".tarefa:has-text('Pagar a internet') .corpo-tarefa");
  await tarefas.waitForSelector(".detalhe input[type=datetime-local]");
  const d = new Date(Date.now() - 60_000);
  const z = (n) => String(n).padStart(2, "0");
  await tarefas.fill(".detalhe input[type=datetime-local]", `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`);
  await tarefas.locator(".detalhe input[type=datetime-local]").dispatchEvent("change");
  const lembrete = await janela((u) => u.includes("app=lembretes"), 40000).catch(() => null);
  ok("lembrete abre a janelinha na hora", lembrete !== null);
  if (lembrete) {
    await lembrete.waitForSelector(".lembrete:has-text('Pagar a internet')");
    await lembrete.click(".lembrete:has-text('Pagar a internet') button:has-text('Concluir')");
    await esperar(1200);
    ok("Concluir no lembrete conclui a tarefa", (await tarefas.locator(".tarefa:has-text('Pagar a internet')").count()) === 0);
  }

  // 5. Abrir uma lista conta como recente
  await tarefas.click(".lateral .item:has-text('Tarefas')", { position: { x: 12, y: 12 } });
  await esperar(500);

  // 6. Recentes e backups nas configurações
  await launcher.bringToFront();
  await launcher.evaluate(() => window.dispatchEvent(new Event("focus")));
  await esperar(800);
  const recentes = await launcher.locator(".recentes").innerText().catch(() => "");
  ok("recentes mostram a nota e a lista", recentes.includes("Compras do mês") && recentes.includes("Tarefas"));
  await launcher.click("button[aria-label='Configurações']");
  await launcher.waitForSelector("dialog.config[open]");
  await esperar(500);
  ok("configurações listam o backup do dia", (await launcher.locator(".copias li").count()) >= 1);
  await launcher.keyboard.press("Escape");

  // 7. Open Calendar: evento pela tela, grade, mês, busca e lembrete
  await launcher.click(".app:has-text('Open Calendar')");
  const cal = await janela((u) => u.includes("app=open-calendar"));
  await cal.waitForSelector(".grade-semana");
  await cal.keyboard.press("Control+n");
  await cal.waitForSelector("dialog.evento[open] .titulo-evento");
  await cal.fill(".titulo-evento", "Consulta no dentista");
  const ini = new Date(Date.now() + 3 * 60_000);
  const z2 = (n) => String(n).padStart(2, "0");
  const dataIni = `${ini.getFullYear()}-${z2(ini.getMonth() + 1)}-${z2(ini.getDate())}`;
  await cal.fill("input[aria-label='Data de início']", dataIni);
  await cal.locator("input[aria-label='Data de início']").dispatchEvent("change");
  await cal.fill("input[aria-label='Hora de início']", `${z2(ini.getHours())}:${z2(ini.getMinutes())}`);
  await cal.locator("input[aria-label='Hora de início']").dispatchEvent("change");
  await cal.selectOption("select[aria-label='Lembrete']", { label: "5 minutos antes" });
  await cal.fill("input[aria-label='Local']", "Clínica Sorriso");
  await cal.click("dialog.evento button:has-text('Criar evento')");
  await cal.waitForSelector(".bloco:has-text('Consulta no dentista')", { timeout: 5000 }).catch(() => {});
  ok("evento criado aparece na semana", (await cal.locator(".bloco:has-text('Consulta no dentista')").count()) === 1);
  await cal.keyboard.press("m");
  await cal.waitForSelector(".mes");
  ok("e na visão Mês", (await cal.locator(".mes .chip:has-text('Consulta no dentista')").count()) === 1);
  await launcher.bringToFront();
  await launcher.keyboard.press("Control+k");
  await launcher.keyboard.type("clinica sorriso");
  await launcher.waitForSelector(".achado", { timeout: 5000 }).catch(() => {});
  ok("busca global acha o evento pelo local", (await launcher.locator(".achado:has-text('Consulta no dentista')").count()) === 1);
  await launcher.keyboard.press("Escape");
  const lemb2 = await (async () => {
    for (let t = 0; t < 40000; t += 500) {
      const p = ctx.pages().find((p) => p.url().includes("app=lembretes"));
      if (p && (await p.locator(".lembrete:has-text('Consulta no dentista')").count().catch(() => 0))) return p;
      await esperar(500);
    }
    return null;
  })();
  ok("lembrete do evento chega na janelinha", lemb2 !== null);
  if (lemb2) {
    await lemb2.click(".lembrete:has-text('Consulta no dentista') button:has-text('Adiar 10 min')");
    await esperar(1000);
    ok("Adiar tira o lembrete da janelinha", (await lemb2.locator(".lembrete:has-text('Consulta no dentista')").count()) === 0);
  }
} catch (e) {
  ok(`sem erro inesperado (${e.message})`, false);
} finally {
  await browser?.close().catch(() => {});
  app.kill();
  await esperar(1500);
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}

const falhas = resultados.filter(([, c]) => !c).length;
console.log(`\n${resultados.length - falhas} de ${resultados.length} passaram`);
process.exit(falhas ? 1 : 0);