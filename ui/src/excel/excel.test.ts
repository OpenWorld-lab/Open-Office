import { describe, expect, it } from "vitest";
import { Colunas, aceitaReferencia, area, intervaloTexto, letras, lerNome, nome } from "./enderecos";

describe("grade", () => {
  it("letras e nomes de células", () => {
    expect([0, 25, 26, 51, 701].map(letras)).toEqual(["A", "Z", "AA", "AZ", "ZZ"]);
    expect(nome(9, 27)).toBe("AB10");
    expect(lerNome("ab10")).toEqual([9, 27]);
    expect(lerNome("$C$3")).toEqual([2, 2]);
    expect(lerNome("A0")).toBeNull();
    expect(intervaloTexto(area([4, 2], [1, 0]))).toBe("A2:C5");
  });
  it("posição das colunas com larguras diferentes", () => {
    const k = new Colunas([[1, 200], [3, 50]]);
    expect([0, 1, 2, 3, 4].map((c) => k.x(c))).toEqual([0, 100, 300, 400, 450]);
    expect([0, 99, 100, 299, 300, 449, 450].map((x) => k.em(x))).toEqual([0, 0, 1, 1, 2, 3, 4]);
  });
  it("clicar põe referência só depois de operador", () => {
    expect(aceitaReferencia("=SOMA(", 6)).toBe(true);
    expect(aceitaReferencia("=A1+", 4)).toBe(true);
    expect(aceitaReferencia("=A1", 3)).toBe(false);
    expect(aceitaReferencia("texto", 5)).toBe(false);
  });
});