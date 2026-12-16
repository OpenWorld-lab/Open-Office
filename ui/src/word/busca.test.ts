import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { acharTodos } from "./busca";
import { paraDocx, definicaoPdf, type No } from "./converter";

const schema = getSchema([StarterKit]);
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "A ação de " }, { type: "text", text: "Ação", marks: [{ type: "bold" }] }, { type: "text", text: "Nova subiu." }] },
    { type: "paragraph", content: [{ type: "text", text: "acao sem acento" }] },
  ],
});

describe("localizar", () => {
  it("acha sem ligar para maiúsculas e acentos, atravessando o negrito", () => {
    const a = acharTodos(doc, "acao", false);
    expect(a.length).toBe(3);
    expect(doc.textBetween(a[1].from, a[1].to)).toBe("Ação");
    expect(doc.textBetween(a[2].from, a[2].to)).toBe("acao");
    expect(acharTodos(doc, "çãoNova", false).length).toBe(1);
  });
  it("diferenciando maiúsculas e acentos", () => {
    expect(acharTodos(doc, "Ação", true).length).toBe(1);
    expect(acharTodos(doc, "", false)).toEqual([]);
  });
});

describe("recuo", () => {
  const d: No = { type: "doc", content: [{ type: "paragraph", attrs: { recuo: 2 }, content: [{ type: "text", text: "Recuado" }] }] };
  it("vai para o .docx e o PDF", async () => {
    const xml = await (await JSZip.loadAsync(await paraDocx(d, "x", async () => ({ largura: 1, altura: 1 })))).file("word/document.xml")!.async("string");
    expect(xml).toContain('w:left="1418"');
    expect(definicaoPdf(d, "x", new Map()).content[0].margin[0]).toBeCloseTo(70.86);
  });
});