// Ponta a ponta contra o app de verdade (specs/010), no Windows.
// O WebView2 abre a porta de depuração; o Playwright se conecta a ela.
// Uso: npx tauri build --debug --no-bundle && npm run e2e
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { servidorMail } from "./servidor-mail.mjs";
import { servidorMatrix } from "./servidor-matrix.mjs";

const exe = process.argv[2] ?? join("src-tauri", "target", "debug", process.platform === "win32" ? "open-office.exe" : "open-office");
const porta = 9333;
const home = mkdtempSync(join(tmpdir(), "open-office-e2e-"));
const resultados = [];
const ok = (nome, cond) => { resultados.push([nome, !!cond]); console.log(`${cond ? "OK     " : "FALHOU "} ${nome}`); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(exe)) { console.error(`não achei ${exe}; rode antes: npx tauri build --debug --no-bundle`); process.exit(2); }

const app = spawn(exe, [], {
  env: { ...process.env, OPEN_OFFICE_HOME: home, OPEN_OFFICE_NO_UPDATE: "1", OPEN_OFFICE_FORA_DA_TELA: "1", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${porta} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream` },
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
  // perto da meia-noite o evento passa para o outro dia e aparece em dois pedaços
  ok("evento criado aparece na semana", (await cal.locator(".bloco:has-text('Consulta no dentista')").count()) >= 1);
  await cal.keyboard.press("m");
  await cal.waitForSelector(".mes");
  ok("e na visão Mês", (await cal.locator(".mes .chip:has-text('Consulta no dentista')").count()) >= 1);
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

  // 8. Open Word: .docx de outro programa, .md, documento novo com várias páginas e PDF
  const docxFora = join(home, "Relatório externo.docx");
  const externo = new Document({ sections: [{ children: [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Relatório trimestral")] }),
    new Paragraph({ children: [new TextRun({ text: "Vendas subiram ", bold: true }), new TextRun("no último trimestre.")] }),
  ] }] });
  writeFileSync(docxFora, Buffer.from(await Packer.toBuffer(externo)));
  const mdArq = join(home, "anotações.md");
  writeFileSync(mdArq, "# Lista da reunião\n\nTexto com **destaque**.\n\n| Item | Dono |\n|---|---|\n| Orçamento | Ana |\n");
  await launcher.evaluate((c) => window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-word", itemId: null, tipo: null, caminho: c }), docxFora);
  const word = await janela((u) => u.includes("app=open-word"));
  await word.waitForSelector(".texto-doc h1", { timeout: 15000 }).catch(() => {});
  ok("Word abre .docx de outro programa", (await word.locator(".texto-doc h1").innerText().catch(() => "")) === "Relatório trimestral" && (await word.locator(".texto-doc strong").count()) >= 1);
  ok("e avisa que veio de outro programa", (await word.locator(".faixa-word").count()) === 1);
  await word.click(".texto-doc p >> nth=-1");
  await word.keyboard.press("End");
  await word.keyboard.type(" Editado no Open Word.");
  await esperar(2500);
  const zipFora = await JSZip.loadAsync(readFileSync(docxFora));
  ok("salvou sozinho no .docx com a cópia exata", !!zipFora.file("openword/documento.json") && (await zipFora.file("word/document.xml").async("string")).includes("Editado no Open Word"));
  ok("e guardou o original ao lado", existsSync(join(home, "Relatório externo (original).docx")));

  await launcher.evaluate((c) => window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-word", itemId: null, tipo: null, caminho: c }), mdArq);
  await word.waitForSelector(".texto-doc table", { timeout: 10000 }).catch(() => {});
  ok("abre .md com tabela", (await word.locator(".texto-doc th").first().innerText().catch(() => "")) === "Item");
  await word.click(".texto-doc h1");
  await word.keyboard.press("End");
  await word.keyboard.type(" (revisada)");
  await esperar(2500);
  ok("salva de volta no .md", readFileSync(mdArq, "utf8").includes("# Lista da reunião (revisada)") && readFileSync(mdArq, "utf8").includes("| Orçamento | Ana |"));

  await word.click("button[aria-label='Voltar para o início']");
  await word.waitForSelector(".inicio-word");
  ok("recentes do Word mostram os dois arquivos", (await word.locator(".lista-docs .t").allInnerTexts()).join("|").includes("anotações.md"));
  await word.click(".cartao-novo:has-text('Documento em branco')");
  await word.waitForSelector(".texto-doc");
  await word.click(".texto-doc");
  for (let i = 0; i < 45; i++) await word.keyboard.type(`Parágrafo ${i + 1} do documento novo, com texto suficiente para ocupar uma linha inteira da folha.\n`, { delay: 0 });
  await esperar(2500);
  const rodape = await word.locator(".rodape-word").innerText();
  ok("documento longo passa para a segunda página", /[2-9] páginas/.test(rodape));
  ok("documento novo vira rascunho salvo", existsSync(join(home, "rascunhos")) && readdirSync(join(home, "rascunhos")).some((f) => f.endsWith(".json")));
  const pdf = join(home, "saida.pdf");
  await word.evaluate(() => localStorage.setItem("open-office-e2e", "1"));
  await word.reload(); // a janela reabre o arquivo que está no endereço dela
  await word.waitForSelector(".texto-doc h1", { timeout: 15000 });
  await esperar(500);
  await word.evaluate((c) => window.__word.pdf(c), pdf).catch((e) => console.log("pdf:", e.message));
  const bytesPdf = existsSync(pdf) ? readFileSync(pdf) : Buffer.alloc(0);
  ok("exporta PDF de verdade com as fontes", bytesPdf.subarray(0, 4).toString() === "%PDF" && bytesPdf.length > 5000 && bytesPdf.includes("Roboto"));
  // sumário, nota de rodapé e comentário
  await word.click(".texto-doc p >> nth=-1");
  await word.keyboard.press("End");
  await word.keyboard.type(" Com nota");
  await word.click("button[aria-label='Nota de rodapé']");
  await word.waitForSelector("dialog.dlg-word[open] textarea");
  await word.keyboard.type("Fonte: pesquisa interna.");
  await word.keyboard.press("Enter");
  await esperar(200);
  await word.keyboard.press("Shift+Home");
  await word.click("button[aria-label='Comentário no trecho selecionado']");
  await word.waitForSelector("dialog.dlg-word[open] textarea");
  await word.keyboard.type("Revisar este trecho");
  await word.keyboard.press("Enter");
  await word.click(".texto-doc h1");
  await word.keyboard.press("Home");
  await word.click("button[aria-label^='Sumário']");
  await esperar(400);
  ok("Word põe sumário com os títulos", (await word.locator(".texto-doc .sumario-item").count()) >= 1);
  ok("nota de rodapé numerada", (await word.locator(".texto-doc .nota-rodape").count()) === 1);
  ok("comentário aparece no painel", (await word.locator(".painel-comentarios .comentario-card").innerText().catch(() => "")).includes("Revisar este trecho"));
  // cabeçalho, rodapé com número e sobrescrito
  await word.click("button[aria-label^='Cabeçalho, rodapé']");
  await word.waitForSelector("dialog.dlg-word[open] input[aria-label='Cabeçalho']");
  await word.fill("input[aria-label='Cabeçalho']", "Relatório interno");
  await word.check("input[aria-label='Número da página']");
  await word.click("dialog.dlg-word[open] button:has-text('Aplicar')");
  await esperar(300);
  ok("cabeçalho e número em todas as folhas", (await word.locator(".cab-folha").first().innerText().catch(() => "")) === "Relatório interno" && (await word.locator(".rod-folha").first().innerText().catch(() => "")) === "1");
  await word.click(".texto-doc p >> nth=-1");
  await word.keyboard.press("End");
  await word.keyboard.type(" m2");
  await word.keyboard.press("Shift+ArrowLeft");
  await word.click("button[aria-label^='Sobrescrito']");
  await esperar(200);
  ok("sobrescrito no trecho", (await word.locator(".texto-doc sup:not(.nota-rodape)").first().innerText().catch(() => "")) === "2");
  // localizar e substituir
  await word.keyboard.press("End");
  await word.keyboard.type(" gato e gato");
  await word.keyboard.press("Control+h");
  await word.waitForSelector(".busca-word input[aria-label='Localizar']");
  await word.fill(".busca-word input[aria-label='Localizar']", "GATO");
  await esperar(200);
  const conta = await word.locator(".busca-word .conta").innerText().catch(() => "");
  await word.fill(".busca-word input[aria-label='Substituir por']", "cão");
  await word.click(".busca-word button:has-text('Tudo')");
  await esperar(300);
  const textoDoc = await word.locator(".texto-doc").innerText();
  ok("localiza sem ligar para maiúsculas e troca tudo", / de 2$/.test(conta) && textoDoc.includes("cão e cão") && !textoDoc.includes("gato"));
  await word.keyboard.press("Escape");
  await launcher.evaluate(() => window.dispatchEvent(new Event("focus")));
  await esperar(800);
  ok("recentes do launcher mostram o documento", (await launcher.locator(".recentes").innerText().catch(() => "")).includes("anotações"));

  // 6. Open Excel: abrir .csv, fórmula em português, salvar sozinho, gráfico e .xlsx
  const csv = join(home, "vendas.csv");
  writeFileSync(csv, "\uFEFFNome;Jan;Fev\r\nAna;10;20,5\r\nBia;7;3\r\n");
  await launcher.evaluate((c) => window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-excel", itemId: null, tipo: null, caminho: c }), csv);
  const excel = await janela((u) => u.includes("app=open-excel"));
  await excel.waitForSelector(".cel[data-ref='A2']", { timeout: 15000 });
  const cel = (r) => excel.locator(`.cel[data-ref='${r}']`).innerText().catch(() => "");
  ok("Excel abre .csv brasileiro", (await cel("A2")) === "Ana" && (await cel("C2")) === "20,5");
  const irPara = async (r) => { await excel.fill(".nome-celula", r); await excel.press(".nome-celula", "Enter"); await excel.focus(".grade-excel"); };
  await irPara("D2");
  await excel.keyboard.type("=SOMA(B2:C2)");
  await excel.keyboard.press("Enter");
  await excel.keyboard.type("=B3/0");
  await excel.keyboard.press("Enter");
  await esperar(300);
  ok("fórmula em português calcula", (await cel("D2")) === "30,5");
  ok("erro aparece em português", (await cel("D3")) === "#DIV/0!");
  await irPara("D2");
  await excel.waitForFunction(() => document.querySelector(".barra-formula .conteudo")?.value === "=SOMA(B2:C2)", null, { timeout: 3000 }).catch(() => {});
  ok("barra mostra a fórmula", (await excel.inputValue(".barra-formula .conteudo")) === "=SOMA(B2:C2)");
  await esperar(2000);
  ok("salvou sozinho no .csv", readFileSync(csv, "utf8").includes("Ana;10;20,5;30,5"));
  await irPara("B2");
  await excel.keyboard.press("Control+z");
  await esperar(300);
  ok("desfazer volta a célula", (await cel("D3")) === "");
  await irPara("A1");
  for (let i = 0; i < 2; i++) await excel.keyboard.press("Shift+ArrowDown");
  for (let i = 0; i < 2; i++) await excel.keyboard.press("Shift+ArrowRight");
  await excel.selectOption("select[aria-label='Inserir gráfico']", "colunas");
  await excel.waitForSelector(".grafico canvas", { timeout: 5000 }).catch(() => {});
  ok("cria gráfico de colunas", (await excel.locator(".grafico canvas").count()) === 1);
  const xlsx = join(home, "vendas.xlsx");
  await excel.evaluate((c) => window.__TAURI_INTERNALS__.invoke("excel_salvar_como", { caminho: c, aba: 0 }), xlsx);
  const zx = await JSZip.loadAsync(readFileSync(xlsx));
  const folha = await zx.file("xl/worksheets/sheet1.xml").async("string");
  ok("salva .xlsx com fórmula e gráfico de verdade", folha.includes("<f>SUM(B2:C2)</f>") && Object.keys(zx.files).some((n) => n.startsWith("xl/charts/chart")) && !!zx.file("openoffice/planilha.json"));
  await launcher.evaluate((c) => window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-excel", itemId: null, tipo: null, caminho: c }), xlsx);
  await esperar(1500);
  ok("reabre o .xlsx igual", (await cel("D2")) === "30,5" && (await excel.locator(".grafico").count()) === 1);
  // classificar, realçar e congelar
  await excel.keyboard.press("Escape");
  await irPara("B2");
  await excel.click("button[aria-label^='Classificar de A a Z']");
  await esperar(400);
  ok("classifica e mantém o cabeçalho", (await cel("A1")) === "Nome" && (await cel("A2")) === "Bia" && (await cel("A3")) === "Ana" && (await cel("D3")) === "30,5");
  await irPara("B2");
  await excel.keyboard.press("Shift+ArrowDown");
  await excel.keyboard.press("Shift+ArrowRight");
  await excel.click("button[aria-label^='Realçar células']");
  await excel.fill(".painel-regras input[aria-label='Valor']", "9");
  await excel.click(".painel-regras button:has-text('Adicionar regra')");
  await esperar(400);
  const fundo = (r) => excel.locator(`.cel[data-ref='${r}']`).evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => "");
  ok("realça os valores maiores que 9", (await fundo("B3")) === "rgb(255, 199, 206)" && (await fundo("B2")) !== "rgb(255, 199, 206)");
  await excel.click(".painel-regras button[aria-label='Fechar']");
  await excel.selectOption("select[aria-label='Congelar painéis']", "linha");
  await esperar(400);
  ok("congela a primeira linha", (await excel.locator(".linhas-fixas .cel").first().innerText().catch(() => "")) === "Nome");
  const xlsx2 = join(home, "vendas2.xlsx");
  await excel.evaluate((c) => window.__TAURI_INTERNALS__.invoke("excel_salvar_como", { caminho: c, aba: 0 }), xlsx2);
  const folha2 = await (await JSZip.loadAsync(readFileSync(xlsx2))).file("xl/worksheets/sheet1.xml").async("string");
  ok("o .xlsx leva a regra e o painel congelado", folha2.includes("<conditionalFormatting") && folha2.includes('state="frozen"'));
  // filtro
  await irPara("A1");
  await excel.click("button[aria-label^='Filtro']");
  await esperar(400);
  await excel.locator("button[aria-label='Filtrar coluna A']").last().click();
  await excel.waitForSelector(".menu-filtro label:has-text('Bia')");
  await excel.click(".menu-filtro label:has-text('Bia') input");
  await excel.click(".menu-filtro button:has-text('OK')");
  await esperar(500);
  ok("filtro esconde a linha desmarcada", (await excel.locator(".cel[data-ref='A2']").count()) === 0 && (await cel("A3")) === "Ana" && (await excel.locator(".cab-lin:has-text('3')").count()) >= 1);
  const xlsx3 = join(home, "vendas3.xlsx");
  await excel.evaluate((c) => window.__TAURI_INTERNALS__.invoke("excel_salvar_como", { caminho: c, aba: 0 }), xlsx3);
  const folha3 = await (await JSZip.loadAsync(readFileSync(xlsx3))).file("xl/worksheets/sheet1.xml").async("string");
  ok("o .xlsx leva o filtro e a linha escondida", folha3.includes("<autoFilter") && /<row r="2"[^>]*hidden="1"/.test(folha3));
  await excel.click("button[aria-label^='Tirar o filtro']");
  await esperar(400);
  ok("tirar o filtro mostra tudo de novo", (await cel("A2")) === "Bia");
  // mesclar e altura de linha
  await irPara("A6");
  await excel.keyboard.type("Título largo");
  await excel.keyboard.press("Enter");
  await irPara("A6");
  await excel.keyboard.press("Shift+ArrowRight");
  await excel.keyboard.press("Shift+ArrowRight");
  await excel.click("button[aria-label^='Mesclar células']");
  await esperar(400);
  const largA6 = Math.max(0, ...(await excel.locator(".cel[data-ref='A6']").evaluateAll((es) => es.map((e) => e.getBoundingClientRect().width))));
  const largA1 = await excel.locator(".cel[data-ref='A1']").evaluate((e) => e.getBoundingClientRect().width).catch(() => 1);
  const alca = excel.locator(".cab-linhas .cab-lin >> nth=2").locator(".alca-lin");
  const bb = await alca.boundingBox();
  if (bb) { await excel.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await excel.mouse.down(); await excel.mouse.move(bb.x + bb.width / 2, bb.y + 23, { steps: 4 }); await excel.mouse.up(); }
  await esperar(500);
  const altA3 = await excel.locator(".cel[data-ref='A3']").evaluate((e) => e.getBoundingClientRect().height).catch(() => 0);
  ok("arrastar o número da linha muda a altura", altA3 > 38);
  const xlsx4 = join(home, "vendas4.xlsx");
  await excel.evaluate((c) => window.__TAURI_INTERNALS__.invoke("excel_salvar_como", { caminho: c, aba: 0 }), xlsx4);
  const folha4 = await (await JSZip.loadAsync(readFileSync(xlsx4))).file("xl/worksheets/sheet1.xml").async("string");
  ok("o .xlsx leva a mescla e a altura", folha4.includes('<mergeCell ref="A6:C6"') && /<row r="3"[^>]*customHeight="1"/.test(folha4));

  // 7. Open Slides: abrir .pptx de outro programa, editar, salvar sozinho, rascunho, PDF e apresentar
  const pptFora = join(home, "Reunião.pptx");
  const gerador = new PptxGenJS();
  gerador.layout = "LAYOUT_WIDE";
  const sl = gerador.addSlide();
  sl.addText("Resultados do trimestre", { x: 0.5, y: 0.4, w: 12, h: 1, fontSize: 36, bold: true });
  sl.addText([{ text: "Vendas subiram", options: { bullet: true, breakLine: true } }, { text: "Custos caíram", options: { bullet: true } }], { x: 0.5, y: 1.6, w: 12, h: 3, fontSize: 24 });
  sl.addShape("ellipse", { x: 10, y: 5, w: 2, h: 1.5, fill: { color: "FF8800" } });
  sl.addNotes("Começar pelos números");
  writeFileSync(pptFora, Buffer.from(await gerador.write({ outputType: "nodebuffer" })));
  await launcher.evaluate((c) => window.__TAURI_INTERNALS__.invoke("abrir_app", { id: "open-slides", itemId: null, tipo: null, caminho: c }), pptFora);
  const slides = await janela((u) => u.includes("app=open-slides"));
  await slides.waitForSelector(".palco-edicao .el-texto", { timeout: 15000 }).catch(() => {});
  const textosSlide = async () => (await slides.locator(".palco-edicao .el-texto").allInnerTexts()).join("|");
  ok("Slides abre .pptx de outro programa", (await textosSlide()).includes("Resultados do trimestre") && (await textosSlide()).includes("Custos caíram") && (await slides.locator(".palco-edicao .el-forma").count()) === 1);
  ok("com aviso e anotações", (await slides.locator(".faixa-word").count()) === 1 && (await slides.inputValue(".notas-slide")) === "Começar pelos números");
  await slides.locator(".palco-edicao .el-texto").first().dblclick();
  await slides.keyboard.press("End");
  await slides.keyboard.type(" (revisado)");
  await slides.keyboard.press("Escape");
  await esperar(2500);
  const zipPpt = await JSZip.loadAsync(readFileSync(pptFora));
  ok("salvou sozinho no .pptx com a cópia exata", !!zipPpt.file("openslides/apresentacao.json") && (await zipPpt.file("ppt/slides/slide1.xml").async("string")).includes("(revisado)"));
  ok("e guardou o original ao lado", existsSync(join(home, "Reunião (original).pptx")));

  await slides.click("button[aria-label='Voltar para o início']");
  await slides.waitForSelector(".temas-inicio");
  ok("recentes do Slides mostram o arquivo", (await slides.locator(".lista-docs .t").allInnerTexts()).join("|").includes("Reunião.pptx"));
  await slides.click(".cartao-tema:has-text('Noite')");
  await slides.waitForSelector(".palco-edicao .el-texto");
  await slides.locator(".palco-edicao .el-texto").first().dblclick();
  await slides.keyboard.type("Apresentação nova");
  for (let i = 0; i < 4; i++) await slides.keyboard.press("Shift+ArrowLeft");
  await slides.keyboard.press("Control+i");
  await esperar(200);
  await slides.keyboard.press("Escape");
  await esperar(200);
  const pedaco = slides.locator(".palco-edicao .el-texto span").first();
  ok("Slides põe itálico só na palavra escolhida", (await pedaco.innerText().catch(() => "")) === "nova" && (await pedaco.evaluate((s) => getComputedStyle(s).fontStyle).catch(() => "")) === "italic" && (await slides.locator(".palco-edicao .el-texto").first().innerText()).includes("Apresentação nova"));
  await slides.selectOption("select[aria-label='Novo slide']", "conteudo");
  await slides.selectOption("select[aria-label='Inserir forma']", "retangulo");
  await slides.selectOption("select[aria-label='Animação']", "esmaecer");
  await slides.keyboard.press("Escape");
  await slides.selectOption("select[aria-label='Transição']", "empurrar");
  await esperar(2000);
  ok("apresentação nova vira rascunho salvo", existsSync(join(home, "rascunhos-slides")) && readdirSync(join(home, "rascunhos-slides")).some((f) => f.endsWith(".json")));
  const pptNovo = join(home, "nova.pptx");
  await slides.evaluate((c) => window.__slides.salvarComo(c), pptNovo);
  const zn = await JSZip.loadAsync(readFileSync(pptNovo));
  const x2 = await zn.file("ppt/slides/slide2.xml").async("string");
  ok("salva .pptx com transição e animação", x2.includes("<p:push") && x2.includes('nodeType="clickEffect"'));
  const pdfSlides = join(home, "slides.pdf");
  await slides.evaluate((c) => window.__slides.pdf(c), pdfSlides);
  const bp = existsSync(pdfSlides) ? readFileSync(pdfSlides) : Buffer.alloc(0);
  ok("exporta PDF com um slide por página", bp.subarray(0, 4).toString() === "%PDF" && (bp.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length === 2);
  await slides.click("button:has-text('Apresentar')");
  await slides.waitForSelector(".apresentando .palco", { timeout: 5000 }).catch(() => {});
  ok("apresentar abre o primeiro slide", (await slides.locator(".apresentando .palco").innerText().catch(() => "")).includes("Apresentação nova"));
  await slides.keyboard.press("ArrowRight");
  await esperar(300);
  const antes = await slides.locator(".apresentando .el-forma").count();
  await slides.keyboard.press("ArrowRight");
  await esperar(300);
  ok("animação aparece no clique", antes === 0 && (await slides.locator(".apresentando .el-forma").count()) === 1);
  await slides.keyboard.press("Escape");
  await esperar(500);
  ok("Esc sai da apresentação", (await slides.locator(".apresentando").count()) === 0);
  // tabela e caixa girada
  await slides.click(".palco-edicao .el-forma");
  await slides.fill("input[aria-label='Girar em graus']", "30");
  await slides.press("input[aria-label='Girar em graus']", "Enter");
  await slides.locator("input[aria-label='Girar em graus']").dispatchEvent("change");
  await slides.selectOption("select[aria-label='Inserir tabela']", "3x3");
  await slides.waitForSelector(".palco-edicao .el-tabela");
  await slides.dblclick(".palco-edicao .el-tabela td >> nth=0");
  await slides.waitForSelector(".palco-edicao .celula-tabela");
  await slides.locator(".palco-edicao .celula-tabela").first().fill("Mês");
  await slides.keyboard.press("Escape");
  await esperar(300);
  // alinhar no slide e copiar formatação
  await slides.click(".palco-edicao .el-forma");
  await slides.selectOption("select[aria-label='Alinhar no slide']", "centro");
  await esperar(200);
  const forma = await slides.locator(".palco-edicao .el-forma").evaluate((e) => ({ x: parseFloat(e.style.left), w: parseFloat(e.style.width) }));
  ok("Slides centraliza a caixa no slide", Math.abs(forma.x - (960 - forma.w) / 2) <= 1);
  const textosEl = slides.locator(".palco-edicao .el-texto");
  await textosEl.nth(0).click();
  await slides.click("button[aria-label^='Copiar formatação']");
  await textosEl.nth(1).click({ force: true });
  await esperar(200);
  const tam = (i) => textosEl.nth(i).locator(".texto-el").evaluate((e) => getComputedStyle(e).fontSize);
  ok("Slides põe tabela e gira a forma", (await slides.locator(".palco-edicao .el-tabela td").first().innerText()) === "Mês" && /rotate\(30deg\)/.test(await slides.locator(".palco-edicao .el-forma").getAttribute("style")));
  const pptTab = join(home, "tabela.pptx");
  await slides.evaluate((c) => window.__slides.salvarComo(c), pptTab);
  const xt = await (await JSZip.loadAsync(readFileSync(pptTab))).file("ppt/slides/slide2.xml").async("string");
  ok("o .pptx leva a tabela e o giro", xt.includes("<a:tbl>") && xt.includes("Mês") && xt.includes('rot="1800000"'));
  // 9. Open Mail contra um servidor de e-mail de mentira, só neste computador
  const srv = await servidorMail();
  srv.por("INBOX", `From: Bia Souza <bia@teste.local>\nTo: ana@teste.local\nSubject: Relatório do mês\nDate: Tue, 15 Dec 2026 10:00:00 -0300\nMessage-ID: <rel1@teste.local>\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary="x"\n\n--x\nContent-Type: text/plain; charset=utf-8\n\nOlá, segue o relatório.\n--x\nContent-Type: text/csv; name="dados.csv"\nContent-Disposition: attachment; filename="dados.csv"\n\na,b\n1,2\n--x--\n`);
  srv.por("INBOX", `From: Loja Exemplo <ofertas@loja.teste>\nTo: ana@teste.local\nSubject: Promoção\nDate: Wed, 16 Dec 2026 09:00:00 -0300\nMessage-ID: <promo@loja.teste>\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\n\n<html><body><h1>Oferta da semana</h1><img src="https://rastreio.loja.teste/pixel.gif"><a href="https://loja.teste">Ver</a></body></html>\n`);
  await launcher.bringToFront();
  await launcher.click(".app:has-text('Open Mail')");
  const correio = await janela((u) => u.includes("app=open-mail"));
  await correio.click("button:has-text('Adicionar conta')");
  await correio.fill("input[aria-label='Seu nome']", "Ana Teste");
  await correio.fill("input[aria-label='E-mail']", srv.usuario);
  await correio.fill("input[aria-label='Senha']", srv.senha);
  await correio.click("button:has-text('Servidores')");
  await correio.fill("input[aria-label='Servidor de entrada']", "127.0.0.1");
  await correio.fill("input[aria-label='Porta de entrada']", String(srv.portaImap));
  await correio.selectOption("select[aria-label='Segurança de entrada']", "nenhuma");
  await correio.fill("input[aria-label='Servidor de saída']", "127.0.0.1");
  await correio.fill("input[aria-label='Porta de saída']", String(srv.portaSmtp));
  await correio.selectOption("select[aria-label='Segurança de saída']", "nenhuma");
  await correio.click("button:has-text('Conectar')");
  await correio.waitForSelector(".item-msg", { timeout: 30000 });
  await esperar(500);
  const pastasMail = await correio.locator(".pasta .nome").allInnerTexts();
  ok("Mail conecta na conta e traz pastas e mensagens", (await correio.locator(".item-msg").count()) === 2 && ["Caixa de entrada", "Enviados", "Lixeira", "Projetos"].every((p) => pastasMail.includes(p)));
  ok("conta as não lidas", (await correio.locator(".pasta.ativa .conta-nl").innerText().catch(() => "")) === "2");
  ok("a senha não fica no banco", !readFileSync(join(home, "open-office.db")).includes(Buffer.from(srv.senha)));
  await correio.click(".item-msg:has-text('Relatório do mês')");
  await correio.waitForSelector(".mensagem .texto-msg");
  ok("abre a mensagem com o anexo", (await correio.locator(".texto-msg").innerText()).includes("segue o relatório") && (await correio.locator(".anexos-msg").innerText()).includes("dados.csv"));
  await esperar(300);
  ok("ler marca como lida no servidor", srv.caixas.INBOX[0].flags.has("\\Seen"));
  await correio.click(".acoes-msg button:has-text('Responder')");
  await correio.waitForSelector(".escrever-dlg textarea");
  const paraResp = await correio.inputValue(".escrever-dlg input[aria-label='Para']");
  const assuntoResp = await correio.inputValue(".escrever-dlg input[aria-label='Assunto']");
  await correio.keyboard.type("Recebi, obrigada!");
  await correio.click(".escrever-dlg button:has-text('Enviar')");
  await correio.waitForSelector(".aviso-mail:has-text('enviada')", { timeout: 20000 });
  await esperar(500);
  const saiu1 = srv.enviados[0]?.bruto ?? "";
  ok("responde com citação e Re:", paraResp.includes("bia@teste.local") && assuntoResp === "Re: Relatório do mês" && saiu1.includes("Recebi, obrigada!") && saiu1.includes("In-Reply-To: <rel1@teste.local>") && /> Ol/.test(saiu1));
  ok("a resposta vai para Enviados e a original fica respondida", srv.caixas.Sent.length === 1 && srv.caixas.INBOX[0].flags.has("\\Answered"));
  await correio.click(".item-msg:has-text('Promoção')");
  await correio.waitForSelector("iframe.corpo-html");
  await esperar(400);
  const htmlMail = await correio.frameLocator("iframe.corpo-html").locator("h1").innerText().catch(() => "");
  ok("mensagem em HTML aparece e bloqueia imagens de fora", htmlMail === "Oferta da semana" && (await correio.locator(".aviso-imagens").count()) === 1);
  await correio.click("button[aria-label='Estrela']");
  await esperar(400);
  ok("estrela vai para o servidor", srv.caixas.INBOX[1].flags.has("\\Flagged"));
  await correio.click("button[aria-label='Apagar']");
  await esperar(800);
  ok("apagar manda para a Lixeira", srv.caixas.Trash.length === 1 && srv.caixas.INBOX.length === 1 && (await correio.locator(".item-msg").count()) === 1);
  srv.por("INBOX", `From: Caio <caio@teste.local>\nTo: ana@teste.local\nSubject: Reunião amanhã\nDate: Wed, 16 Dec 2026 11:00:00 -0300\nMessage-ID: <reuniao@teste.local>\n\nÀs 10h?\n`);
  await correio.click("button[aria-label='Atualizar']");
  await correio.waitForSelector(".item-msg:has-text('Reunião amanhã')", { timeout: 15000 }).catch(() => {});
  ok("atualizar traz a mensagem nova", (await correio.locator(".item-msg:has-text('Reunião amanhã')").count()) === 1);
  await correio.fill(".busca-mail", "reuni");
  await esperar(500);
  ok("busca nas mensagens", (await correio.locator(".item-msg").count()) === 1);
  await correio.fill(".busca-mail", "");
  srv.fechar();

  // 10. Open Teams contra um servidor Matrix de mentira, só neste computador
  const mx = await servidorMatrix();
  const geral = mx.sala("bia", { nome: "Geral", topico: "Avisos do time", convidar: [], membros: ["ana", "caio"] });
  mx.falar(geral, "caio", "Bom dia, time!");
  mx.falar(geral, "bia", { msgtype: "m.file", body: "pauta.pdf", url: mx.midia(Buffer.from("%PDF-1.4 pauta"), "application/pdf"), info: { size: 14, mimetype: "application/pdf" } });
  const dmBia = mx.sala("bia", { convidar: ["ana"], direta: true });
  mx.falar(dmBia, "bia", "Oi Ana! Pode revisar o plano?");
  await launcher.bringToFront();
  await launcher.click(".app:has-text('Open Teams')");
  const conversa = await janela((u) => u.includes("app=open-teams"));
  await conversa.waitForSelector(".entrar-teams");
  await conversa.fill(".entrar-teams input >> nth=0", mx.url);
  await conversa.fill(".entrar-teams input >> nth=1", "ana");
  await conversa.fill(".entrar-teams input >> nth=2", "senha-errada");
  await conversa.click(".entrar-teams button:has-text('Entrar')");
  await conversa.waitForSelector(".entrar-teams .erro", { timeout: 20000 });
  ok("Teams avisa senha errada", (await conversa.locator(".entrar-teams .erro").innerText()).includes("senha errados"));
  await conversa.fill(".entrar-teams input >> nth=2", "senha-de-teste");
  await conversa.click(".entrar-teams button:has-text('Entrar')");
  await conversa.waitForSelector(".item-sala:has-text('Geral')", { timeout: 30000 });
  await esperar(800);
  ok("Teams entra e lista canais e convites", (await conversa.locator(".item-sala").count()) === 2 && (await conversa.locator(".salas h2:has-text('Convites')").count()) === 1);
  ok("a sessão não fica no banco do Open Office", !readFileSync(join(home, "open-office.db")).includes(Buffer.from("senha-de-teste")));
  await conversa.click(".item-sala:has-text('Geral')");
  await conversa.waitForSelector(".msg:has-text('Bom dia, time!')", { timeout: 15000 });
  ok("abre o canal com mensagens e arquivo", (await conversa.locator(".arquivo-msg:has-text('pauta.pdf')").count()) === 1 && (await conversa.locator(".cab-conversa h1").innerText()) === "Geral");
  await conversa.fill(".caixa-msg", "Bom dia! Vou ver a pauta.");
  await conversa.keyboard.press("Enter");
  await conversa.waitForSelector(".msg.minha:has-text('Vou ver a pauta')", { timeout: 15000 });
  ok("manda mensagem no canal", mx.recebidos.some((r) => r.sala === geral && r.conteudo.body === "Bom dia! Vou ver a pauta."));
  mx.falar(geral, "caio", "Combinado, reunião às 15h");
  await conversa.waitForSelector(".msg:has-text('reunião às 15h')", { timeout: 15000 }).catch(() => {});
  ok("mensagem nova chega sozinha", (await conversa.locator(".msg:has-text('reunião às 15h')").count()) === 1);
  await conversa.click(".item-sala:has-text('bia')");
  await conversa.waitForSelector(".convite-card");
  await conversa.click(".convite-card button:has-text('Aceitar')");
  await conversa.waitForSelector(".msg:has-text('Pode revisar o plano')", { timeout: 20000 }).catch(() => {});
  ok("aceita o convite e vê a conversa", (await conversa.locator(".msg:has-text('Pode revisar o plano')").count()) === 1 && (await conversa.locator(".salas h2:has-text('Convites')").count()) === 0);
  await conversa.click("button:has-text('+ Canal')");
  await conversa.fill(".dialogo-teams input >> nth=0", "Projeto Aurora");
  await conversa.fill(".dialogo-teams input >> nth=2", mx.mxid("bia"));
  await conversa.click(".dialogo-teams button:has-text('Criar')");
  await conversa.waitForSelector(".cab-conversa h1:has-text('Projeto Aurora')", { timeout: 20000 });
  const criada = mx.recebidos.find((r) => r.tipo === "createRoom")?.conteudo;
  ok("cria canal cifrado e convida", criada?.name === "Projeto Aurora" && criada.invite?.includes(mx.mxid("bia")) && criada.initial_state?.some((e) => e.type === "m.room.encryption"));
  await esperar(500);
  await conversa.fill(".caixa-msg", "Segredo do projeto");
  await conversa.keyboard.press("Enter");
  await conversa.waitForSelector(".msg.minha:has-text('Segredo do projeto')", { timeout: 20000 }).catch(() => {});
  const cifrada = mx.recebidos.find((r) => r.tipo === "m.room.encrypted");
  ok("mensagem no canal cifrado sai cifrada e aparece aberta para quem mandou", !!cifrada && !JSON.stringify(cifrada.conteudo).includes("Segredo") && (await conversa.locator(".msg.minha:has-text('Segredo do projeto')").count()) === 1);
  const arq = join(home, "notas-reuniao.txt");
  writeFileSync(arq, "pauta: orçamento");
  await conversa.evaluate(([s, c]) => window.__TAURI_INTERNALS__.invoke("teams_enviar_arquivo", { sala: s, caminho: c }), [geral, arq]);
  await esperar(500);
  ok("manda arquivo", mx.recebidos.some((r) => r.sala === geral && r.conteudo.msgtype === "m.file" && r.conteudo.body === "notas-reuniao.txt"));
  // chamadas: a Bia é simulada numa outra janela do app, com câmera e microfone de mentira
  const achar = async (f) => { for (let i = 0; i < 60; i++) { const r = f(); if (r) return r; await esperar(250); } return null; };
  await conversa.click(".item-sala:has-text('bia')");
  await conversa.waitForSelector("button[aria-label='Chamada de vídeo']");
  const ofertaBia = await launcher.evaluate(async () => {
    const pc = new RTCPeerConnection(); window.__bia = pc;
    const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    s.getTracks().forEach((t) => pc.addTrack(t, s));
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => { const t = setTimeout(r, 3000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }; });
    return pc.localDescription.sdp;
  });
  mx.evento(dmBia, "bia", "m.call.invite", { call_id: "chamada1", party_id: "bia1", version: "1", lifetime: 60000, offer: { type: "offer", sdp: ofertaBia } });
  await conversa.waitForSelector(".chamada[data-fase='tocando']", { timeout: 15000 });
  ok("chamada de vídeo toca", (await conversa.locator(".chamada .estado-chamada").innerText()).includes("vídeo"));
  await conversa.click(".chamada button[aria-label='Atender']");
  const resposta = await achar(() => mx.recebidos.find((r) => r.tipo === "m.call.answer"));
  if (resposta) await launcher.evaluate((sdp) => window.__bia.setRemoteDescription({ type: "answer", sdp }), resposta.conteudo.answer.sdp);
  await conversa.waitForSelector(".chamada[data-fase='em-curso']", { timeout: 20000 }).catch(() => {});
  await esperar(500);
  const conectou = await launcher.evaluate(() => window.__bia.connectionState);
  const videoChegou = await conversa.evaluate(() => document.querySelector(".tela-remota")?.srcObject?.getVideoTracks().length ?? 0);
  ok("atende e a chamada conecta com vídeo", conectou === "connected" && videoChegou > 0);
  await conversa.click(".chamada button[aria-label='Desligar']");
  await esperar(600);
  ok("desligar avisa a outra pessoa", mx.recebidos.some((r) => r.tipo === "m.call.hangup" && r.conteudo.call_id === "chamada1") && (await conversa.locator(".chamada").count()) === 0);
  await launcher.evaluate(() => window.__bia.close());
  await conversa.click("button[aria-label='Chamada de voz']");
  const conviteAna = await achar(() => mx.recebidos.find((r) => r.tipo === "m.call.invite"));
  const respBia = await launcher.evaluate(async (sdp) => {
    const pc = new RTCPeerConnection(); window.__bia = pc;
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => pc.addTrack(t, s));
    await pc.setRemoteDescription({ type: "offer", sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((r) => { const t = setTimeout(r, 3000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }; });
    return pc.localDescription.sdp;
  }, conviteAna?.conteudo.offer.sdp ?? "");
  mx.evento(dmBia, "bia", "m.call.answer", { call_id: conviteAna?.conteudo.call_id, party_id: "bia2", version: "1", answer: { type: "answer", sdp: respBia } });
  await conversa.waitForSelector(".chamada[data-fase='em-curso']", { timeout: 20000 }).catch(() => {});
  ok("liga só com voz e a outra pessoa atende", !!conviteAna && !conviteAna.conteudo.offer.sdp.includes("m=video") && (await conversa.locator(".chamada[data-fase='em-curso']").count()) === 1
    && mx.recebidos.some((r) => r.tipo === "m.call.select_answer" && r.conteudo.selected_party_id === "bia2"));
  mx.evento(dmBia, "bia", "m.call.hangup", { call_id: conviteAna?.conteudo.call_id, party_id: "bia2", version: "1" });
  await conversa.waitForSelector(".chamada", { state: "detached", timeout: 10000 }).catch(() => {});
  await esperar(800);
  ok("quando a outra pessoa desliga, a chamada fecha e fica na conversa", (await conversa.locator(".chamada").count()) === 0 && (await conversa.locator(".evento:has-text('Chamada encerrada')").count()) >= 1);
  await launcher.evaluate(() => window.__bia.close());  // chamada em grupo no canal Geral: Bia já está, Ana entra, depois Caio chega (os dois simulados na outra janela)
  const GRUPO = "org.openworld.call.member";
  await conversa.click(".item-sala:has-text('Geral')");
  mx.evento(geral, "bia", GRUPO, { conf_id: "conf1", acao: "entrou", video: true });
  await conversa.waitForSelector(".faixa-grupo", { timeout: 15000 }).catch(() => {});
  ok("canal mostra a chamada em grupo em andamento", (await conversa.locator(".faixa-grupo").innerText().catch(() => "")).includes("1 pessoa"));
  await conversa.click(".faixa-grupo button:has-text('Entrar') >> nth=0");
  const entrouAna = await achar(() => mx.recebidos.find((r) => r.tipo === GRUPO && r.conteudo.acao === "entrou"));
  const ofertaBiaG = await launcher.evaluate(async () => {
    const pc = new RTCPeerConnection(); window.__biaG = pc;
    const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    s.getTracks().forEach((t) => pc.addTrack(t, s));
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => { const t = setTimeout(r, 3000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }; });
    return pc.localDescription.sdp;
  });
  mx.evento(geral, "bia", "m.call.invite", { call_id: "g-bia", party_id: "biaG", version: "1", lifetime: 60000, conf_id: "conf1", invitee: mx.mxid("ana"), offer: { type: "offer", sdp: ofertaBiaG } });
  const respAnaBia = await achar(() => mx.recebidos.find((r) => r.tipo === "m.call.answer" && r.conteudo.call_id === "g-bia"));
  if (respAnaBia) await launcher.evaluate((sdp) => window.__biaG.setRemoteDescription({ type: "answer", sdp }), respAnaBia.conteudo.answer.sdp);
  mx.evento(geral, "caio", GRUPO, { conf_id: "conf1", acao: "entrou", video: true });
  const conviteCaio = await achar(() => mx.recebidos.find((r) => r.tipo === "m.call.invite" && r.conteudo.invitee === mx.mxid("caio")));
  const respCaio = await launcher.evaluate(async (sdp) => {
    const pc = new RTCPeerConnection(); window.__caioG = pc;
    const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    s.getTracks().forEach((t) => pc.addTrack(t, s));
    await pc.setRemoteDescription({ type: "offer", sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((r) => { const t = setTimeout(r, 3000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }; });
    return pc.localDescription.sdp;
  }, conviteCaio?.conteudo.offer.sdp ?? "");
  mx.evento(geral, "caio", "m.call.answer", { call_id: conviteCaio?.conteudo.call_id, party_id: "caioG", version: "1", conf_id: "conf1", answer: { type: "answer", sdp: respCaio } });
  for (let i = 0; i < 40 && (await conversa.locator(".chamada.grupo .quadro:has-text('conectando')").count()) > 0; i++) await esperar(250);
  await esperar(500);
  const estados = await launcher.evaluate(() => [window.__biaG.connectionState, window.__caioG.connectionState]);
  ok("entra na chamada em grupo e conecta com as duas pessoas", !!entrouAna && estados.every((e) => e === "connected")
    && (await conversa.locator(".chamada.grupo .quadro").count()) === 3 && (await conversa.locator(".chamada.grupo .quadro:has-text('conectando')").count()) === 0);
  ok("na chamada em grupo cada um vê o próprio vídeo", await conversa.evaluate(() => document.querySelector(".chamada.grupo .quadro.meu video")?.srcObject?.getVideoTracks().length ?? 0) > 0);
  ok("quem estava liga e quem chegou é chamado", conviteCaio?.conteudo.conf_id === "conf1" && mx.recebidos.some((r) => r.tipo === "m.call.select_answer" && r.conteudo.selected_party_id === "caioG"));
  mx.evento(geral, "caio", GRUPO, { conf_id: "conf1", acao: "saiu", video: true });
  await esperar(1000);
  ok("quem sai some da grade", (await conversa.locator(".chamada.grupo .quadro").count()) === 2);
  await conversa.click(".chamada.grupo button[aria-label='Sair da chamada']");
  await esperar(800);
  ok("sair da chamada em grupo desliga e avisa o canal", (await conversa.locator(".chamada").count()) === 0
    && mx.recebidos.some((r) => r.tipo === "m.call.hangup" && r.conteudo.call_id === "g-bia") && mx.recebidos.some((r) => r.tipo === GRUPO && r.conteudo.acao === "saiu"));
  await launcher.evaluate(() => { window.__biaG.close(); window.__caioG.close(); });  ok("a sessão fica guardada para a próxima vez", existsSync(join(home, "teams-sessao")));
  const depois = await conversa.evaluate(() => window.__TAURI_INTERNALS__.invoke("teams_sair", {}).then(() => window.__TAURI_INTERNALS__.invoke("teams_estado", {})));
  ok("sair da conta apaga a sessão e a cópia local", depois === null && !existsSync(join(home, "teams-sessao")) && !existsSync(join(home, "teams")));
  if (mx.desconhecidos.size) console.log("rotas Matrix sem resposta:", [...mx.desconhecidos].join(", "));
  mx.fechar();} catch (e) {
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