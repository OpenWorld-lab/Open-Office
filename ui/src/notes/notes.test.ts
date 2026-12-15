import { describe, expect, it } from "vitest";
import { alternarMarcacao, extensaoDaImagem, paraBase64 } from "./marcacao";
import { arvore, type Pasta } from "./api";

const aplicar = (doc: string, r: ReturnType<typeof alternarMarcacao>) => {
  let s = doc;
  for (const m of [...r.mudancas].sort((a, b) => b.from - a.from)) s = s.slice(0, m.from) + m.insert + s.slice(m.to ?? m.from);
  return s;
};

describe("negrito e itálico", () => {
  it("liga e desliga o negrito", () => {
    const r = alternarMarcacao("oi mundo", 3, 8, "**");
    expect(aplicar("oi mundo", r)).toBe("oi **mundo**");
    expect([r.de, r.ate]).toEqual([5, 10]);
    const r2 = alternarMarcacao("oi **mundo**", 5, 10, "**");
    expect(aplicar("oi **mundo**", r2)).toBe("oi mundo");
  });
  it("itálico dentro de negrito adiciona em vez de tirar", () => {
    expect(aplicar("**mundo**", alternarMarcacao("**mundo**", 2, 7, "*"))).toBe("***mundo***");
    expect(aplicar("***mundo***", alternarMarcacao("***mundo***", 3, 8, "*"))).toBe("**mundo**");
  });
});

describe("imagens", () => {
  it("descobre a extensão pelo tipo ou pelo nome", () => {
    expect(extensaoDaImagem("image/jpeg")).toBe("jpg");
    expect(extensaoDaImagem("", "foto.PNG")).toBe("png");
    expect(extensaoDaImagem("application/pdf", "a.pdf")).toBeNull();
  });
  it("converte bytes grandes para base64", () => {
    const bytes = new Uint8Array(100_000).fill(65);
    expect(atob(paraBase64(bytes)).length).toBe(100_000);
  });
});

describe("árvore de pastas", () => {
  it("põe as subpastas logo abaixo da pasta mãe", () => {
    const p = (id: number, pai: number | null, nome: string): Pasta => ({ id, pai_id: pai, nome, notas: 0 });
    const a = arvore([p(1, null, "A"), p(2, null, "B"), p(3, 1, "A1"), p(4, 3, "A1a"), p(5, 99, "Órfã")]);
    expect(a.map((x) => `${x.nivel}${x.nome}`)).toEqual(["0A", "1A1", "2A1a", "0B", "0Órfã"]);
  });
});