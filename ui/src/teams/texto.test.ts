import { describe, expect, it } from "vitest";
import { agrupar, dia, enderecos, iniciais, juntar, tamanho } from "./texto";
import type { Msg } from "./api";

const m = (id: string, autor: string, ts: number, tipo: Msg["tipo"] = "texto"): Msg => ({ id, autor, nome_autor: autor, ts, tipo, texto: id, arquivo: null, minha: false });

describe("texto do Teams", () => {
  it("faz iniciais", () => {
    expect(iniciais("@ana.souza:x.org")).toBe("AS");
    expect(iniciais("Bia")).toBe("BI");
  });
  it("separa endereços", () => expect(enderecos("@a:x.org, @b:x.org;@c:x.org")).toEqual(["@a:x.org", "@b:x.org", "@c:x.org"]));
  it("nomeia dias", () => {
    const hoje = new Date(2026, 11, 16, 15);
    expect(dia(new Date(2026, 11, 16, 9).getTime(), hoje)).toBe("Hoje");
    expect(dia(new Date(2026, 11, 15, 23).getTime(), hoje)).toBe("Ontem");
  });
  it("agrupa mensagens seguidas", () => {
    const hoje = new Date(2026, 11, 16, 15);
    const t = new Date(2026, 11, 16, 10).getTime();
    const l = agrupar([m("1", "@a", t), m("2", "@a", t + 60000), m("3", "@b", t + 120000), m("4", "@b", t + 3600000)], hoje);
    expect(l.map((x) => x.continua)).toEqual([false, true, false, false]);
    expect(l[0].novoDia).toBe("Hoje");
    expect(l[1].novoDia).toBeNull();
  });
  it("junta páginas sem repetir", () => {
    expect(juntar([m("1", "@a", 1), m("2", "@a", 2)], [m("2", "@a", 2), m("3", "@a", 3)]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("mostra tamanho", () => expect(tamanho(1536 * 1024)).toBe("1,5 MB"));
});