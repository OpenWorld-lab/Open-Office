import { describe, expect, it } from "vitest";
import { APPS } from "./apps";
import { temaEfetivo } from "./kit/tema";

describe("apps", () => {
  it("tem os 8 apps da estrutura, sem repetir", () => {
    expect(APPS.map((a) => a.id)).toEqual([
      "open-notes", "open-tasks", "open-word", "open-excel",
      "open-slides", "open-calendar", "open-mail", "open-teams",
    ]);
  });
});

describe("tema", () => {
  it("segue o sistema quando pedido", () => {
    expect(temaEfetivo("sistema", true)).toBe("dark");
    expect(temaEfetivo("sistema", false)).toBe("light");
  });
  it("respeita a escolha fixa", () => {
    expect(temaEfetivo("escuro", false)).toBe("dark");
    expect(temaEfetivo("claro", true)).toBe("light");
  });
});