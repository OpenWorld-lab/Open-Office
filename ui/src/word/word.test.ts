import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { A4, ALTURA_UTIL, PASSO, paginar } from "./pagina";
import { PARTE_FIEL, contarPalavras, deDocx, definicaoPdf, paraDocx, paraMarkdown, perdeNoMarkdown, tamanhoNaPagina, tarefasDoMarkdown, tituloDe, type No } from "./converter";

const t = (text: string, ...marks: string[]): No => ({ type: "text", text, marks: marks.map((m) => ({ type: m })) });
const p = (...content: No[]): No => ({ type: "paragraph", content });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const doc: No = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [t("Relatório de vendas")] },
    p(t("Texto com "), t("negrito", "bold"), t(" e "), t("itálico", "italic"), t(".")),
    { type: "bulletList", content: [{ type: "listItem", content: [p(t("um"))] }, { type: "listItem", content: [p(t("dois")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("dois.um"))] }] }] }] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p(t("feito"))] }] },
    { type: "table", content: [
      { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("Mês"))] }, { type: "tableHeader", content: [p(t("Total"))] }] },
      { type: "tableRow", content: [{ type: "tableCell", content: [p(t("Jan"))] }, { type: "tableCell", content: [p(t("10 | 20"))] }] },
    ] },
    { type: "image", attrs: { src: PNG, alt: "logo" } },
    { type: "quebraPagina" },
    p(t("Fim.")),
  ],
};
const medir = async () => ({ largura: 1200, altura: 600 });

describe("paginação A4", () => {
  it("bloco que não cabe vai para a próxima folha", () => {
    const r = paginar([{ altura: ALTURA_UTIL - 50 }, { altura: 100 }, { altura: 30 }]);
    expect(r.espacos[0]).toBe(0);
    expect(r.espacos[1]).toBe(Math.round(PASSO - (ALTURA_UTIL - 50)));
    expect(r.espacos[2]).toBe(0);
    expect(r.paginas).toBe(2);
  });
  it("quebra manual começa folha nova", () => {
    const r = paginar([{ altura: 40, quebraDepois: true }, { altura: 40 }]);
    expect(r.espacos[1]).toBe(Math.round(PASSO - 40));
    expect(r.paginas).toBe(2);
  });
  it("título não fica sozinho no pé da folha", () => {
    const quase = ALTURA_UTIL - 60;
    const r = paginar([{ altura: quase }, { altura: 40, comProximo: true }, { altura: 120 }]);
    expect(r.espacos[1]).toBeGreaterThan(0); // o título já vai para a folha seguinte, junto com o texto
    expect(r.espacos[2]).toBe(0);
  });
  it("bloco maior que a folha atravessa, e o seguinte segue na área de texto", () => {
    const r = paginar([{ altura: ALTURA_UTIL + 200 }, { altura: 20 }]);
    expect(r.espacos[0]).toBe(0);
    expect(r.espacos[1]).toBeGreaterThan(0); // pula a margem e o vão
    expect(r.paginas).toBe(2);
    expect(A4.largura).toBeCloseTo(793.7, 0);
  });
});

describe("texto do documento", () => {
  it("conta palavras e acha o título", () => {
    expect(tituloDe(doc)).toBe("Relatório de vendas");
    expect(contarPalavras({ type: "doc", content: [p(t("Olá, mundo! D'água e bem-vindo 2026."))] })).toBe(6);
  });
  it("imagem nunca passa da largura útil", () => {
    expect(tamanhoNaPagina({}, { largura: 1200, altura: 600 }).largura).toBeLessThan(610);
    expect(tamanhoNaPagina({ width: 200 }, { largura: 1200, altura: 600 })).toEqual({ largura: 200, altura: 100 });
  });
});

describe(".md", () => {
  it("itens - [ ] viram lista de tarefas", () => {
    const html = tarefasDoMarkdown("<ul>\n<li>[ ] comprar pão</li>\n<li>[x] pagar luz</li>\n</ul>\n<ul>\n<li>normal</li>\n</ul>");
    expect(html).toContain('<ul data-type="taskList">');
    expect(html).toContain('<li data-type="taskItem" data-checked="false">comprar pão');
    expect(html).toContain('<li data-type="taskItem" data-checked="true">pagar luz');
    expect(html).toContain("<ul>\n<li>normal</li>");
  });
  it("vira Markdown com tabela, listas, tarefas e imagens em pasta", () => {
    const { md, imagens } = paraMarkdown(doc, "Relatório_imagens");
    expect(md).toContain("# Relatório de vendas");
    expect(md).toContain("Texto com **negrito** e *itálico*.");
    expect(md).toContain("- dois\n  - dois.um");
    expect(md).toContain("- [x] feito");
    expect(md).toContain("| Mês | Total |\n| --- | --- |\n| Jan | 10 \\| 20 |");
    expect(md).toContain("![logo](Relat%C3%B3rio_imagens/imagem-1.png)");
    expect(imagens).toHaveLength(1);
    expect(perdeNoMarkdown(doc)).toBe(true); // o título centralizado se perde
    expect(perdeNoMarkdown({ type: "doc", content: [p(t("simples"))] })).toBe(false);
  });
});

describe(".docx", () => {
  it("gera um .docx válido com a cópia exata e reabre sem perder nada", async () => {
    const bytes = await paraDocx(doc, "Relatório", medir);
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Relatório de vendas");
    expect(xml).toContain('w:val="center"');
    expect(zip.file(PARTE_FIEL)).toBeTruthy();
    expect(await zip.file("[Content_Types].xml")!.async("string")).toContain('Extension="json"');
    expect(Object.keys(zip.files).some((f) => f.startsWith("word/media/"))).toBe(true);
    const lido = await deDocx(bytes);
    expect(lido.fiel).toBe(true);
    expect(lido.doc).toEqual(doc);
  });
  it("se o document.xml mudou fora do app, não usa a cópia", async () => {
    const zip = await JSZip.loadAsync(await paraDocx(doc, "R", medir));
    const xml = await zip.file("word/document.xml")!.async("string");
    zip.file("word/document.xml", xml.replace("Fim.", "Fim, editado no outro programa."));
    const mexido = await zip.generateAsync({ type: "uint8array" });
    const j = JSON.parse(await zip.file(PARTE_FIEL)!.async("string"));
    expect(j.doc).toEqual(doc);
    await expect(deDocx(mexido).then((r) => r.fiel)).resolves.toBe(false);
  });
});

describe("PDF", () => {
  it("monta A4 com margens, títulos, tabela com cabeçalho e quebra de página", () => {
    const d = definicaoPdf(doc, "Relatório", new Map([[PNG, { largura: 1200, altura: 600 }]]));
    expect(d.pageSize).toBe("A4");
    expect(d.pageMargins[0]).toBeCloseTo(70.87, 1);
    expect(d.content[0]).toMatchObject({ alignment: "center" });
    expect(d.content[0].text[0]).toMatchObject({ text: "Relatório de vendas", bold: true, fontSize: 22 });
    const tabela = d.content.find((c: any) => c.table);
    expect(tabela.table.headerRows).toBe(1);
    expect(d.content.some((c: any) => c.pageBreak === "after")).toBe(true);
    expect(d.content.find((c: any) => c.image).width).toBeLessThan(460);
  });
});

describe("sumário, notas e comentários", () => {
  const com = { type: "comentario", attrs: { id: "c1", texto: "Conferir o número", quando: 1765000000000 } };
  const d: No = {
    type: "doc",
    content: [
      { type: "sumario" },
      { type: "heading", attrs: { level: 1 }, content: [t("Introdução")] },
      p(t("Vendas subiram"), { type: "notaRodape", attrs: { texto: "Dados de 2026." } }, t(" muito "), { type: "text", text: "neste ano", marks: [com] }, t(".")),
      { type: "heading", attrs: { level: 2 }, content: [t("Detalhes")] },
    ],
  };
  it("vão para o .docx de verdade", async () => {
    const zip = await JSZip.loadAsync(await paraDocx(d, "x", medir));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Sumário");
    expect(xml).toContain("w:footnoteReference");
    expect(xml).toContain("w:commentRangeStart");
    expect(await zip.file("word/footnotes.xml")!.async("string")).toContain("Dados de 2026.");
    expect(await zip.file("word/comments.xml")!.async("string")).toContain("Conferir o número");
    expect((await deDocx(await paraDocx(d, "x", medir))).doc).toEqual(d);
  });
  it("vão para o Markdown e o PDF", () => {
    const { md } = paraMarkdown(d, "img");
    expect(md).toContain("- Introdução\n  - Detalhes");
    expect(md).toContain("Vendas subiram[^1]");
    expect(md).toContain("[^1]: Dados de 2026.");
    expect(perdeNoMarkdown(d)).toBe(true);
    const pdf = JSON.stringify(definicaoPdf(d, "x", new Map()).content);
    expect(pdf).toContain('"sup":true');
    expect(pdf).toContain("Dados de 2026.");
  });
});

describe("cabeçalho, rodapé, entrelinhas, sobrescrito", () => {
  const d: No = {
    type: "doc",
    attrs: { cabecalho: "Relatório interno", rodape: "Empresa X", numeroPagina: true },
    content: [
      { type: "paragraph", attrs: { entrelinhas: 1.5 }, content: [t("Água é H"), { type: "text", text: "2", marks: [{ type: "subscrito" }] }, t("O e E = mc"), { type: "text", text: "2", marks: [{ type: "sobrescrito" }] }] },
    ],
  };
  it("vão para o .docx", async () => {
    const zip = await JSZip.loadAsync(await paraDocx(d, "x", medir));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('w:line="360"');
    expect(xml).toContain('w:vertAlign w:val="subscript"');
    expect(xml).toContain('w:vertAlign w:val="superscript"');
    const nomes = Object.keys(zip.files);
    const cab = nomes.find((n) => /word\/header\d*\.xml/.test(n))!, rod = nomes.find((n) => /word\/footer\d*\.xml/.test(n))!;
    expect(await zip.file(cab)!.async("string")).toContain("Relatório interno");
    const r = await zip.file(rod)!.async("string");
    expect(r).toContain("Empresa X");
    expect(r).toContain("PAGE");
    expect((await deDocx(await paraDocx(d, "x", medir))).doc).toEqual(d);
  });
  it("vão para o PDF", () => {
    const def = definicaoPdf(d, "x", new Map());
    expect(def.header().text).toBe("Relatório interno");
    expect(def.footer(3).text).toBe("Empresa X  ·  3");
    const c = JSON.stringify(def.content);
    expect(c).toContain('"sub":true');
    expect(c).toContain('"sup":true');
    expect(c).toContain('"lineHeight":1.72');
    expect(perdeNoMarkdown(d)).toBe(true);
  });
});
