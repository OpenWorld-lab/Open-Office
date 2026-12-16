import { describe, expect, it } from "vitest";
import { ALTURA, Linhas } from "./enderecos";

describe("linhas escondidas pelo filtro", () => {
  const l = new Linhas([2, 3, 7]);
  it("posição pula as escondidas", () => {
    expect(l.y(0)).toBe(0);
    expect(l.y(2)).toBe(2 * ALTURA);
    expect(l.y(4)).toBe(2 * ALTURA);
    expect(l.y(8)).toBe(5 * ALTURA);
  });
  it("acha a linha à vista em y", () => {
    expect(l.em(0)).toBe(0);
    expect(l.em(2 * ALTURA + 1)).toBe(4);
    expect(l.em(4 * ALTURA)).toBe(6);
    expect(l.em(5 * ALTURA)).toBe(8);
  });
  it("andar pula as escondidas", () => {
    expect(l.visivel(2, 1)).toBe(4);
    expect(l.visivel(3, -1)).toBe(1);
    expect(l.visivel(5, 1)).toBe(5);
    expect(new Linhas([0, 1]).visivel(1, -1)).toBe(2);
  });
  it("sem filtro é a conta de sempre", () => {
    expect(new Linhas().y(10)).toBe(10 * ALTURA);
    expect(new Linhas().em(10 * ALTURA + 5)).toBe(10);
  });
});