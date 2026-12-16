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
  it("alturas diferentes mudam a posição", () => {
    const x = new Linhas([3], [[1, 40], [5, 10]]);
    expect(x.y(1)).toBe(ALTURA);
    expect(x.y(2)).toBe(ALTURA + 40);
    expect(x.y(4)).toBe(ALTURA * 2 + 40);
    expect(x.y(6)).toBe(ALTURA * 3 + 40 + 10);
    expect(x.altura(1)).toBe(40);
    expect(x.em(ALTURA + 39)).toBe(1);
    expect(x.em(ALTURA * 2 + 40)).toBe(4);
  });
});