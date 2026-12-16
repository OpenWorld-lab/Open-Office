import { For, Show, createEffect, createResource, createSignal, on, onCleanup, onMount } from "solid-js";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { quandoFoi } from "../kit/tempo";
import { excelApi, type Estilo, type Formato, type Info, type Mudanca } from "./api";
import { area, intervaloTexto, lerNome, nome } from "./enderecos";
import Grade, { type Edicao, type Sel } from "./Grade";
import Regras from "./Regras";
import "../word/word.css";
import "./excel.css";

const nomeArq = (c: string) => c.split(/[\\/]/).pop() ?? c;
const FORMATOS: [Formato, string][] = [["geral", "Geral"], ["numero", "Número"], ["moeda", "Moeda (R$)"], ["porcentagem", "Porcentagem"], ["data", "Data"], ["texto", "Texto"]];

export default function Excel(props: { caminho: string | null }) {
  const [info, setInfo] = createSignal<Info | null>(null);
  const [aba, setAba] = createSignal(0);
  const [estilos, setEstilos] = createSignal<Estilo[]>([]);
  const [sel, setSel] = createSignal<Sel>({ a: [0, 0], b: [0, 0] });
  const [edicao, setEdicao] = createSignal<Edicao | null>(null);
  const [versao, setVersao] = createSignal(0);
  const [barra, setBarra] = createSignal("");
  const [status, setStatus] = createSignal<"salvo" | "editando" | "salvando" | "erro">("salvo");
  const [aviso, setAviso] = createSignal("");
  const [faixa, setFaixa] = createSignal("");
  const [renomeando, setRenomeando] = createSignal<number | null>(null);
  const [painelRegras, setPainelRegras] = createSignal(false);
  const [recentes, { refetch: recarregarRecentes }] = createResource(() => excelApi.recentes().catch(() => []));
  const [rascunhos, { refetch: recarregarRascunhos }] = createResource(() => excelApi.rascunhos().catch(() => []));
  let espera: ReturnType<typeof setTimeout> | undefined;
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  let mudouDesdeSalvar = false;
  let salvando: Promise<void> | null = null;
  let fila: Promise<void> = Promise.resolve();

  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 5000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e instanceof Error ? e.message : e)); } };

  // ---------- salvar ----------
  async function salvarAgora() {
    clearTimeout(espera);
    if (salvando) await salvando;
    if (!info() || !mudouDesdeSalvar) return;
    mudouDesdeSalvar = false;
    setStatus("salvando");
    salvando = (async () => {
      try {
        const copia = await excelApi.salvar(aba());
        if (copia) avisar(`O arquivo original foi guardado como "${nomeArq(copia)}".`);
        setStatus(mudouDesdeSalvar ? "editando" : "salvo");
      } catch (e) { mudouDesdeSalvar = true; setStatus("erro"); avisar(`Não consegui salvar: ${e}`); }
    })();
    await salvando;
    salvando = null;
  }
  const mudou = () => {
    mudouDesdeSalvar = true;
    setStatus("editando");
    setVersao((v) => v + 1);
    excelApi.info().then((i) => { if (i) { setEstilos(i.estilos); setInfo({ ...info()!, abas: i.abas }); } }).catch(() => {});
    clearTimeout(espera);
    espera = setTimeout(salvarAgora, 1000);
  };

  // ---------- abrir ----------
  const mostrar = (i: Info) => {
    setInfo(i); setEstilos(i.estilos); setAba(0); setSel({ a: [0, 0], b: [0, 0] }); setEdicao(null);
    setFaixa(i.avisos.join(" · ")); setStatus("salvo"); mudouDesdeSalvar = false; setVersao((v) => v + 1);
  };
  const abrir = (c: string) => tentar(async () => { await salvarAgora(); mostrar(await excelApi.abrir(c)); recarregarRecentes(); });
  const abrirArquivo = () => tentar(async () => {
    const c = await open({ filters: [{ name: "Planilhas", extensions: ["xlsx", "csv"] }] });
    if (typeof c === "string") await abrir(c);
  });
  const nova = () => tentar(async () => { await salvarAgora(); mostrar(await excelApi.novo()); mudouDesdeSalvar = true; salvarAgora(); });
  const salvarComo = () => tentar(async () => {
    const i = info();
    if (!i) return;
    const c = await save({ defaultPath: i.caminho ? nomeArq(i.caminho) : "Planilha.xlsx", filters: [{ name: "Planilha do Excel", extensions: ["xlsx"] }, { name: "CSV (só a aba atual)", extensions: ["csv"] }] });
    if (!c) return;
    if (c.toLowerCase().endsWith(".csv") && !(await ask("O .csv guarda só a aba atual e só os valores (sem fórmulas, formatação nem gráficos). Salvar assim mesmo?", { title: "Salvar em .csv?", kind: "warning", okLabel: "Salvar em .csv", cancelLabel: "Cancelar" }))) return;
    setStatus("salvando");
    const ni = await excelApi.salvarComo(c, aba());
    setInfo({ ...ni, avisos: [] });
    mudouDesdeSalvar = false;
    setStatus("salvo");
    recarregarRascunhos(); recarregarRecentes();
    avisar(`Salvo em ${nomeArq(c)}.`);
  });
  const fechar = () => tentar(async () => { await salvarAgora(); setInfo(null); recarregarRecentes(); recarregarRascunhos(); });

  // ---------- células ----------
  const confirmar = (texto: string, dl: number, dc: number) => tentar(async () => {
    const [l, c] = sel().b;
    const a = aba();
    setEdicao(null);
    const p: [number, number] = [Math.max(0, l + dl), Math.max(0, c + dc)];
    setSel({ a: p, b: p });
    // grava em fila: digitando rápido, uma célula não passa a outra
    fila = fila.then(async () => {
      try {
        setEstilos(await excelApi.definir(a, l, c, texto));
        mudou();
      } catch (e) {
        avisar(String(e));
        setSel({ a: [l, c], b: [l, c] });
        setEdicao({ texto, naBarra: false });
      }
    });
    await fila;
  });
  createEffect(on(() => [sel().b[0], sel().b[1], aba(), versao()], async () => {
    if (!info() || edicao()) return;
    setBarra(await excelApi.conteudo(aba(), sel().b[0], sel().b[1]).catch(() => ""));
  }));
  const selArea = () => area(sel().a, sel().b);
  const estiloAtivo = () => estilos()[0] && estilos()[0];
  const formatar = (m: Mudanca) => tentar(async () => { setEstilos(await excelApi.formatar(aba(), selArea(), m)); mudou(); });
  const [estiloSel, { refetch: recarregarEstiloSel }] = createResource(() => [sel().b[0], sel().b[1], aba(), versao()] as const, async ([l, c, a]) => {
    const j = await excelApi.janela(a, [l, c, l, c]).catch(() => null);
    return j?.celulas[0]?.estilo ?? 0;
  });
  const est = () => estilos()[estiloSel() ?? 0] ?? estiloAtivo();
  const autosoma = () => tentar(async () => {
    const [l, c] = sel().b;
    const f = await excelApi.autosoma(aba(), l, c);
    setEdicao({ texto: f, naBarra: false });
  });
  const criarGrafico = (tipo: string) => tentar(async () => {
    const [l1, c1, l2, c2] = selArea();
    if (l1 === l2 && c1 === c2) { avisar("Selecione as células com os dados (com os títulos) e clique em Gráfico."); return; }
    await excelApi.criarGrafico(aba(), intervaloTexto([l1, c1, l2, c2]), tipo, (c2 + 2) * 100 + 16, l1 * 24 + 12);
    mudou();
  });

  const classificar = (crescente: boolean) => tentar(async () => {
    const [area, cab] = await excelApi.classificar(aba(), selArea(), sel().b[1], crescente);
    setSel({ a: [area[0], area[1]], b: [area[2], area[3]] });
    mudou();
    avisar(`Classificado ${crescente ? "de A a Z" : "de Z a A"} pela coluna ${nome(0, sel().b[1]).replace(/\d+$/, "")}${cab ? "; a primeira linha ficou parada (cabeçalho)" : ""}.`);
  });
  const mesclar = () => tentar(async () => {
    const [mesclou, apagou] = await excelApi.mesclar(aba(), selArea());
    mudou();
    avisar(mesclou ? (apagou ? "Células mescladas. Ficou só o conteúdo da primeira; Ctrl+Z desfaz." : "Células mescladas.") : "Células separadas.");
  });
  const [temFiltro, setTemFiltro] = createSignal(false);
  const filtro = () => tentar(async () => {
    if (temFiltro()) { await excelApi.filtrar(aba(), null); mudou(); avisar("Filtro tirado: todas as linhas voltaram."); return; }
    const area = await excelApi.filtrar(aba(), selArea());
    if (area) setSel({ a: [area[0], area[1]], b: [area[0], area[1]] });
    mudou();
    avisar("Filtro ligado: use ▾ nos títulos para escolher o que aparece.");
  });
  const congelar = (v: string) => tentar(async () => {
    const [l, c] = sel().b;
    const [fl, fc] = v === "linha" ? [1, 0] : v === "coluna" ? [0, 1] : v === "aqui" ? [l, c] : [0, 0];
    if (v === "aqui" && !l && !c) { avisar("Escolha a célula abaixo e à direita do que vai ficar parado (por exemplo B2)."); return; }
    await excelApi.congelar(aba(), fl, fc);
    mudou();
  });

  // ---------- abas ----------
  const novaAba = () => tentar(async () => { const i = await excelApi.abaNova(); mudou(); setAba(i); });
  const renomear = (i: number, n: string) => tentar(async () => { setRenomeando(null); if (n.trim() && n !== info()!.abas[i]) { await excelApi.abaRenomear(i, n); mudou(); } });
  const apagarAba = (i: number) => tentar(async () => {
    if (!(await ask(`A aba "${info()!.abas[i]}" e tudo nela vão ser apagados.`, { title: "Apagar aba?", kind: "warning", okLabel: "Apagar aba", cancelLabel: "Cancelar" }))) return;
    await excelApi.abaApagar(i); setAba(Math.max(0, i - 1)); mudou();
  });

  // ---------- atalhos ----------
  const atalho = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    const fazer = (f: () => void) => { e.preventDefault(); f(); };
    if (k === "s" && e.shiftKey) fazer(salvarComo);
    else if (k === "s") fazer(() => { mudouDesdeSalvar = true; info()?.caminho ? salvarAgora() : salvarComo(); });
    else if (k === "o") fazer(abrirArquivo);
    else if (k === "n") fazer(nova);
    else if (!edicao() && info() && (k === "z" || k === "y")) fazer(() => tentar(async () => { if (await excelApi.desfazer(k === "y")) mudou(); }));
    else if (!edicao() && info() && k === "b") fazer(() => formatar({ negrito: !est()?.negrito }));
    else if (!edicao() && info() && k === "i") fazer(() => formatar({ italico: !est()?.italico }));
    else if (!edicao() && info() && k === "u") fazer(() => formatar({ sublinhado: !est()?.sublinhado }));
  };
  onMount(async () => {
    window.addEventListener("keydown", atalho);
    if (props.caminho) abrir(props.caminho);
    if (localStorage.getItem("open-office-e2e") === "1") (window as any).__excel = { xlsx: () => (window as any).__TAURI_INTERNALS__.invoke("excel_xlsx_base64") };
    if (!dentroDoApp) return;
    const j = getCurrentWebviewWindow();
    const p1 = await j.listen<{ caminho?: string }>("abrir-item", (e) => e.payload.caminho && abrir(e.payload.caminho));
    const p2 = await j.onCloseRequested(async () => { await salvarAgora(); });
    onCleanup(() => { p1(); p2(); });
  });
  onCleanup(() => window.removeEventListener("keydown", atalho));
  void recarregarEstiloSel;

  const B = (p: { t: string; titulo: string; ligado?: boolean; fazer: () => void; classe?: string }) => (
    <button class={`ferr ${p.classe ?? ""}`} classList={{ ligado: !!p.ligado }} title={p.titulo} aria-label={p.titulo} aria-pressed={p.ligado} onMouseDown={(e) => e.preventDefault()} onClick={p.fazer}>{p.t}</button>
  );

  return (
    <div class="excel">
      <Show when={info()} fallback={
        <div class="inicio-excel">
          <div class="marca-excel"><Icone nome="tabela" tamanho={22} /> <h1>Open Excel</h1></div>
          <div class="acoes-inicio">
            <button class="cartao-novo" onClick={nova}><span class="folhinha"><Icone nome="mais" tamanho={28} /></span><span>Planilha em branco</span><small>Ctrl+N</small></button>
            <button class="cartao-novo" onClick={abrirArquivo}><span class="folhinha"><Icone nome="pasta" tamanho={28} /></span><span>Abrir arquivo</span><small>.xlsx ou .csv · Ctrl+O</small></button>
          </div>
          <Show when={(rascunhos() ?? []).length}>
            <h2 class="micro-label">Rascunhos</h2>
            <ul class="lista-docs">
              <For each={rascunhos()}>{(r) => (
                <li><button onClick={() => tentar(async () => mostrar(await excelApi.abrirRascunho(r.id)))}><Icone nome="tabela" tamanho={18} /><span class="t">{r.titulo || "Planilha sem título"}</span><span class="c" /><span class="q">{quandoFoi(r.alterado_em)}</span></button>
                  <button class="mini" aria-label={`Apagar rascunho ${r.titulo}`} onClick={() => tentar(async () => { if (await ask("Apagar este rascunho? Não dá para desfazer.", { title: "Apagar rascunho?", kind: "warning", okLabel: "Apagar", cancelLabel: "Cancelar" })) { await excelApi.apagarRascunho(r.id); recarregarRascunhos(); } })}><Icone nome="lixeira" tamanho={15} /></button></li>
              )}</For>
            </ul>
          </Show>
          <h2 class="micro-label">Recentes</h2>
          <Show when={(recentes() ?? []).length} fallback={<p class="dica">As planilhas que você abrir ou salvar aparecem aqui.</p>}>
            <ul class="lista-docs">
              <For each={recentes()}>{(r) => (
                <li><button onClick={() => abrir(r.caminho)} title={r.caminho}><Icone nome="tabela" tamanho={18} /><span class="t">{nomeArq(r.caminho)}</span><span class="c">{r.caminho.replace(/[^\\/]+$/, "")}</span><span class="q">{quandoFoi(r.aberto_em)}</span></button></li>
              )}</For>
            </ul>
          </Show>
        </div>
      }>
        <header class="topo-excel">
          <button class="icone-botao" title="Voltar para o início" aria-label="Voltar para o início" onClick={fechar}><Icone nome="voltar" tamanho={18} /></button>
          <div class="nome-doc">
            <b>{info()!.caminho ? nomeArq(info()!.caminho!) : "Planilha sem título"}</b>
            <span class="onde">{info()!.caminho ?? "Rascunho: ainda não foi salva num arquivo"}</span>
          </div>
          <button class="botao" onClick={abrirArquivo}><Icone nome="pasta" tamanho={16} /> Abrir</button>
          <button class="botao primario" onClick={salvarComo}>{info()!.caminho ? "Salvar como" : "Salvar"}</button>
        </header>
        <div class="ferramentas" role="toolbar" aria-label="Formatação">
          <B t="↶" titulo="Desfazer (Ctrl+Z)" fazer={() => tentar(async () => { if (await excelApi.desfazer(false)) mudou(); })} />
          <B t="↷" titulo="Refazer (Ctrl+Y)" fazer={() => tentar(async () => { if (await excelApi.desfazer(true)) mudou(); })} />
          <span class="sep" />
          <B t="N" classe="b" titulo="Negrito (Ctrl+B)" ligado={est()?.negrito} fazer={() => formatar({ negrito: !est()?.negrito })} />
          <B t="I" classe="i" titulo="Itálico (Ctrl+I)" ligado={est()?.italico} fazer={() => formatar({ italico: !est()?.italico })} />
          <B t="S" classe="u" titulo="Sublinhado (Ctrl+U)" ligado={est()?.sublinhado} fazer={() => formatar({ sublinhado: !est()?.sublinhado })} />
          <label class="ferr cor" title="Cor do texto"><span style={{ "border-color": est()?.cor ?? "currentColor" }}>A</span><input type="color" aria-label="Cor do texto" value={est()?.cor ?? "#000000"} onChange={(e) => formatar({ cor: e.currentTarget.value })} /></label>
          <label class="ferr cor" title="Cor de fundo"><span class="balde" style={{ "border-color": est()?.fundo ?? "#ffff00" }}>▧</span><input type="color" aria-label="Cor de fundo" value={est()?.fundo ?? "#ffff00"} onChange={(e) => formatar({ fundo: e.currentTarget.value })} /></label>
          <B t="⊘" titulo="Tirar cores" fazer={() => formatar({ cor: null, fundo: null })} />
          <span class="sep" />
          <B t="⇤" titulo="Alinhar à esquerda" ligado={est()?.alinhar === "esquerda"} fazer={() => formatar({ alinhar: "esquerda" })} />
          <B t="↔" titulo="Centralizar" ligado={est()?.alinhar === "centro"} fazer={() => formatar({ alinhar: "centro" })} />
          <B t="⇥" titulo="Alinhar à direita" ligado={est()?.alinhar === "direita"} fazer={() => formatar({ alinhar: "direita" })} />
          <B t="↵" titulo="Quebrar texto" ligado={est()?.quebrar} fazer={() => formatar({ quebrar: !est()?.quebrar })} />
          <B t="▦" titulo="Bordas" ligado={est()?.borda} fazer={() => formatar({ borda: !est()?.borda })} />
          <span class="sep" />
          <select class="campo formato" aria-label="Formato do número" value={est()?.formato ?? "geral"} onChange={(e) => formatar({ formato: e.currentTarget.value as Formato })}>
            <For each={FORMATOS}>{([v, n]) => <option value={v}>{n}</option>}</For>
          </select>
          <B t=",0" titulo="Menos casas decimais" fazer={() => formatar({ mais_casas: -1 })} />
          <B t=",00" titulo="Mais casas decimais" fazer={() => formatar({ mais_casas: 1 })} />
          <span class="sep" />
          <B t="Σ" titulo="AutoSoma" fazer={autosoma} />
          <select class="campo grafico-tipo" aria-label="Inserir gráfico" value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; if (v) criarGrafico(v); }}>
            <option value="" disabled>Gráfico…</option><option value="colunas">Colunas</option><option value="barras">Barras</option><option value="linhas">Linhas</option><option value="pizza">Pizza</option>
          </select>
          <span class="sep" />
          <B t="A↓Z" titulo="Classificar de A a Z pela coluna da célula ativa" fazer={() => classificar(true)} />
          <B t="Z↓A" titulo="Classificar de Z a A pela coluna da célula ativa" fazer={() => classificar(false)} />
          <B t="⊞" titulo="Mesclar células (ou separar as mescladas)" fazer={mesclar} />
          <B t="▽" titulo={temFiltro() ? "Tirar o filtro" : "Filtro (a primeira linha do bloco são os títulos)"} ligado={temFiltro()} fazer={filtro} />
          <B t="◐" titulo="Realçar células (formatação condicional)" ligado={painelRegras()} fazer={() => setPainelRegras(!painelRegras())} />
          <select class="campo" aria-label="Congelar painéis" value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; if (v) congelar(v); }}>
            <option value="" disabled>Congelar…</option><option value="linha">Primeira linha</option><option value="coluna">Primeira coluna</option><option value="aqui">Acima e à esquerda da célula</option><option value="nada">Descongelar</option>
          </select>
        </div>
        <div class="barra-formula">
          <input class="nome-celula" aria-label="Célula" value={intervaloTexto(selArea())}
            onKeyDown={(e) => { if (e.key === "Enter") { const p = lerNome(e.currentTarget.value); if (p) setSel({ a: p, b: p }); else avisar("Escreva uma célula, como B12."); } }} />
          <span class="fx">fx</span>
          <input class="conteudo" aria-label="Conteúdo da célula" value={edicao()?.texto ?? barra()} spellcheck={false}
            onFocus={() => { if (!edicao()) setEdicao({ texto: barra(), naBarra: true }); }}
            onInput={(e) => setEdicao({ texto: e.currentTarget.value, naBarra: true })}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); confirmar(e.currentTarget.value, 1, 0); (document.querySelector(".grade-excel") as HTMLElement)?.focus(); }
              if (e.key === "Escape") { setEdicao(null); (document.querySelector(".grade-excel") as HTMLElement)?.focus(); }
            }} />
        </div>
        <Show when={faixa()}><div class="faixa-excel">{faixa()} <button class="mini" aria-label="Fechar aviso" onClick={() => setFaixa("")}><Icone nome="fechar" tamanho={14} /></button></div></Show>
        <Show when={aba()} keyed>
          {(a) => <Grade aba={a} estilos={estilos()} versao={versao()} sel={sel()} setSel={setSel} edicao={edicao()} setEdicao={setEdicao} confirmar={confirmar} mudou={mudou} avisar={avisar} aoFiltro={setTemFiltro} />}
        </Show>
        <Show when={aba() === 0}>
          <Grade aba={0} estilos={estilos()} versao={versao()} sel={sel()} setSel={setSel} edicao={edicao()} setEdicao={setEdicao} confirmar={confirmar} mudou={mudou} avisar={avisar} aoFiltro={setTemFiltro} />
        </Show>
        <Show when={painelRegras()}>
          <Regras aba={aba()} area={selArea()} fechar={() => setPainelRegras(false)} mudou={mudou} avisar={avisar} />
        </Show>
        <footer class="rodape-excel">
          <div class="abas" role="tablist">
            <For each={info()!.abas}>{(n, i) => (
              <Show when={renomeando() !== i()} fallback={
                <input class="campo nome-aba" value={n} aria-label="Nome da aba" ref={(el) => setTimeout(() => { el.focus(); el.select(); })}
                  onKeyDown={(e) => { if (e.key === "Enter") renomear(i(), e.currentTarget.value); if (e.key === "Escape") setRenomeando(null); }} onBlur={(e) => renomear(i(), e.currentTarget.value)} />
              }>
                <button role="tab" class="aba" classList={{ ativa: aba() === i() }} aria-selected={aba() === i()} onClick={() => { setAba(i()); setSel({ a: [0, 0], b: [0, 0] }); }}
                  onDblClick={() => setRenomeando(i())} title="Clique duas vezes para renomear">
                  {n}
                  <Show when={info()!.abas.length > 1 && aba() === i()}><span class="x" role="button" aria-label={`Apagar aba ${n}`} onClick={(e) => { e.stopPropagation(); apagarAba(i()); }}>✕</span></Show>
                </button>
              </Show>
            )}</For>
            <button class="mini" aria-label="Nova aba" title="Nova aba" onClick={novaAba}><Icone nome="mais" tamanho={15} /></button>
          </div>
          <span class="espaco" />
          <span class="status-excel" classList={{ erro: status() === "erro" }}>{{ salvo: info()!.caminho ? "Salvo" : "Rascunho salvo", editando: "Editando…", salvando: "Salvando…", erro: "Não salvo" }[status()]}</span>
          <span class="pos">{nome(sel().b[0], sel().b[1])}</span>
        </footer>
      </Show>
      <Show when={aviso()}><div class="aviso-excel" role="status">{aviso()}</div></Show>
    </div>
  );
}