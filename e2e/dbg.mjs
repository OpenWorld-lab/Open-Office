import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const home = mkdtempSync(join(tmpdir(), "oo-dbg-"));
const app = spawn("src-tauri/target/debug/open-office.exe", [], { env: { ...process.env, OPEN_OFFICE_HOME: home, OPEN_OFFICE_NO_UPDATE: "1", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9334" }, stdio: "inherit" });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let b; for (let i = 0; i < 60 && !b; i++) { try { b = await chromium.connectOverCDP("http://127.0.0.1:9334"); } catch { await esperar(500); } }
const ctx = b.contexts()[0];
const p = ctx.pages()[0]; console.log("pagina:", p.url());
p.on("console", (m) => console.log("console:", m.type(), m.text()));
await p.waitForSelector(".grade");
const r = await p.evaluate(async () => { try { await window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-notes", itemId: null, tipo: null }); return "ok"; } catch (e) { return "erro: " + e; } });
console.log("abrir_app:", r);
await esperar(4000);
console.log("contextos:", b.contexts().length, "paginas:", b.contexts().flatMap((c) => c.pages().map((x) => x.url())));
const alvos = await (await fetch("http://127.0.0.1:9334/json/list")).json(); console.log("alvos cdp:", alvos.map((a) => a.type + " " + a.url));
await b.close().catch(() => {}); app.kill();
