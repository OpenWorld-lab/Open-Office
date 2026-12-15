import { describe, expect, it } from "vitest";
import { partesDoTrecho, porApp } from "./trecho";
import { quandoFoi } from "../kit/tempo";
import { eTema } from "../kit/tema";

describe("trecho da busca", () => {
  it("marca só o que foi achado", () => {
    expect(partesDoTrecho("levar o \u0002orçamento\u0003 impresso")).toEqual([
      { texto: "levar o ", destaque: false },
      { texto: "orçamento", destaque: true },
      { texto: " impresso", destaque: false },
    ]);
  });
  it("não interpreta HTML", () => {
    expect(partesDoTrecho("<b>oi</b>")).toEqual([{ texto: "<b>oi</b>", destaque: false }]);
  });
  it("agrupa por app na ordem em que aparecem", () => {
    const g = porApp([{ app: "b", n: 1 }, { app: "a", n: 2 }, { app: "b", n: 3 }]);
    expect(g.map(([app, itens]) => [app, itens.map((i) => i.n)])).toEqual([["b", [1, 3]], ["a", [2]]]);
  });
});

describe("quando foi", () => {
  const agora = new Date(2026, 11, 15, 15, 0).getTime();
  it("fala em minutos, horas, ontem e dias", () => {
    expect(quandoFoi(agora - 10_000, agora)).toBe("agora mesmo");
    expect(quandoFoi(agora - 5 * 60_000, agora)).toBe("há 5 min");
    expect(quandoFoi(new Date(2026, 11, 15, 9, 0).getTime(), agora)).toBe("há 6 h");
    expect(quandoFoi(new Date(2026, 11, 14, 23, 0).getTime(), agora)).toBe("ontem");
    expect(quandoFoi(new Date(2026, 11, 11, 8, 0).getTime(), agora)).toBe("há 4 dias");
    expect(quandoFoi(new Date(2026, 10, 2, 8, 0).getTime(), agora)).toBe("02/11/2026");
  });
});

describe("tema salvo", () => {
  it("só aceita os três valores", () => {
    expect(eTema("claro")).toBe(true);
    expect(eTema("azul")).toBe(false);
    expect(eTema(null)).toBe(false);
  });
});