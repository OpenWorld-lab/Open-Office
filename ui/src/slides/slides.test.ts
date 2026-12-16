import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { caixaTexto, duplicarSlide, marcar, moverItem, pedacos, tirarMarca, tudoCom, mudarTabela, novaApresentacao, novaTabela, novoSlide, tituloDe, trocarLayout, type Texto } from "./modelo";
import { PARTE_FIEL, dePptx, enxertar, paraPptx } from "./pptx";

const textos = (s: { elementos: any[] }) => s.elementos.filter((e): e is Texto => e.tipo === "texto");

describe("modelo", () => {
  it("layout novo traz as caixas e trocar mantém o texto", () => {
    const s = novoSlide("conteudo");
    expect(textos(s).map((e) => e.papel)).toEqual(["titulo", "corpo"]);
    textos(s)[0].texto = "Resultados";
    textos(s)[1].texto = "Cresceu 20%";
    const d = trocarLayout(s, "duas");
    expect(textos(d).map((e) => e.texto)).toEqual(["Resultados", "Cresceu 20%", ""]);
    const so = trocarLayout(s, "so-titulo");
    expect(textos(so).map((e) => [e.papel, e.texto])).toEqual([["titulo", "Resultados"], ["livre", "Cresceu 20%"]]);
  });
  it("duplicar troca ids, mover reordena, título vem do primeiro título", () => {
    const a = novaApresentacao();
    textos(a.slides[0])[0].texto = "Plano 2027\nsegunda linha";
    const d = duplicarSlide(a.slides[0]);
    expect(d.id).not.toBe(a.slides[0].id);
    expect(d.elementos[0].id).not.toBe(a.slides[0].elementos[0].id);
    expect(moverItem([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(tituloDe(a)).toBe("Plano 2027");
  });
});

describe(".pptx", () => {
  it("põe transição e animações na ordem certa do XML", () => {
    const s = novoSlide("conteudo");
    s.transicao = "esmaecer";
    s.elementos[1].animacao = "subir";
    const xml = `<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="7" name="os-${s.elementos[1].id}"/></p:nvSpPr></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    const r = enxertar(xml, s);
    expect(r).toMatch(/<\/p:clrMapOvr><p:transition spd="med"><p:fade\/><\/p:transition><p:timing>/);
    expect(r).toContain('<p:spTgt spid="7"/>');
    expect(r).toContain("ppt_y");
  });
  it("grava um .pptx de verdade e reabre igual", async () => {
    const a = novaApresentacao("noite");
    textos(a.slides[0])[0].texto = "Plano 2027";
    textos(a.slides[0])[1].texto = "Equipe de vendas";
    const s2 = novoSlide("conteudo");
    textos(s2)[0].texto = "Metas";
    textos(s2)[1].texto = "Crescer 20%\nAbrir 3 lojas";
    s2.elementos[1].animacao = "esmaecer";
    s2.transicao = "empurrar";
    s2.notas = "Falar devagar";
    s2.elementos.push({ id: "forma1", tipo: "forma", forma: "elipse", x: 700, y: 380, w: 120, h: 120, preenchimento: "#ff7ab6", borda: null, espessura: 2, animacao: "zoom" });
    s2.elementos.push({ id: "img1", tipo: "imagem", src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", x: 40, y: 400, w: 100, h: 100, animacao: "nenhuma" });
    a.slides.push(s2);
    const bytes = await paraPptx(a);
    const zip = await JSZip.loadAsync(bytes);
    const x2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
    expect(x2).toContain("<p:push");
    expect((x2.match(/nodeType="clickEffect"/g) ?? []).length).toBe(2);
    expect(x2).toContain("Abrir 3 lojas");
    expect(Object.keys(zip.files).some((n) => n.startsWith("ppt/media/"))).toBe(true);
    expect(Object.keys(zip.files).some((n) => n.startsWith("ppt/notesSlides/"))).toBe(true);
    expect(zip.file(PARTE_FIEL)).toBeTruthy();
    if (process.env.SAIDA_PPTX) (await import("node:fs")).writeFileSync(process.env.SAIDA_PPTX, bytes);
    const volta = await dePptx(bytes);
    expect(volta.fiel).toBe(true);
    expect(volta.apresentacao).toEqual(a);
  });
  it("grava tabela e caixa girada no .pptx", async () => {
    const a = novaApresentacao("claro");
    const s = novoSlide("branco");
    s.elementos.push({ ...novaTabela(2, 2, 80, 140, 400), id: "tab1", celulas: [["Mês", "Vendas"], ["Jan", "120"]] });
    s.elementos.push({ id: "f1", tipo: "forma", forma: "retangulo", x: 600, y: 100, w: 100, h: 60, preenchimento: "#ff0000", borda: null, espessura: 1, animacao: "nenhuma", giro: 30 });
    a.slides.push(s);
    const bytes = await paraPptx(a);
    const x = await (await JSZip.loadAsync(bytes)).file("ppt/slides/slide2.xml")!.async("string");
    expect(x).toContain("<a:tbl>");
    expect(x).toContain("Vendas");
    expect(x).toContain('rot="1800000"');
    expect((await dePptx(bytes)).apresentacao).toEqual(a);
  });
  it("tabela ganha e perde linhas e colunas", () => {
    let t = novaTabela(2, 3, 0, 0, 300);
    t = mudarTabela(t, false, 2, 1);
    t = mudarTabela(t, true, 0, -1);
    expect(t.celulas.length).toBe(3);
    expect(t.celulas[0].length).toBe(2);
    expect(mudarTabela(novaTabela(1, 1, 0, 0, 10), true, 0, -1).celulas[0].length).toBe(1);
  });
});

describe("formatação por palavra", () => {
  it("marca, junta e tira trechos", () => {
    const tx = "Vendas subiram\nmuito";
    let tr = marcar(tx, undefined, 0, 6, { negrito: true });
    tr = marcar(tx, tr, 3, 10, { cor: "#ff0000" });
    expect(tr).toEqual([{ de: 0, ate: 3, negrito: true }, { de: 3, ate: 6, negrito: true, cor: "#ff0000" }, { de: 6, ate: 10, cor: "#ff0000" }]);
    expect(pedacos(tx, tr)[0].map((p) => p.t)).toEqual(["Ven", "das", " sub", "iram"]);
    expect(pedacos(tx, tr)[1]).toEqual([{ t: "muito", m: {} }]);
    expect(tirarMarca(tr, "cor")).toEqual([{ de: 0, ate: 6, negrito: true }]);
    const e = { ...caixaTexto("livre", 0, 0, 200, 50, tx), trechos: tr };
    expect(tudoCom(e, 0, 6, "negrito")).toBe(true);
    expect(tudoCom(e, 0, 7, "negrito")).toBe(false);
  });
  it("vai para o .pptx em pedaços e volta igual", async () => {
    const a = novaApresentacao("claro");
    const s = novoSlide("branco");
    s.elementos.push({ ...caixaTexto("livre", 50, 50, 400, 100, "Lucro alto"), id: "t1", trechos: [{ de: 6, ate: 10, negrito: true, cor: "#cc0000" }] });
    a.slides.push(s);
    const bytes = await paraPptx(a);
    const x = await (await JSZip.loadAsync(bytes)).file("ppt/slides/slide2.xml")!.async("string");
    expect(x).toMatch(/<a:rPr[^>]*b="1"[^>]*>(?:(?!<\/a:r>).)*CC0000(?:(?!<\/a:r>).)*<a:t>alto<\/a:t>/);
    expect(x).toContain("<a:t>Lucro </a:t>");
    expect((await dePptx(bytes)).apresentacao).toEqual(a);
  });
});