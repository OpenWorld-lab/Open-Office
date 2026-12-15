import { describe, expect, it } from "vitest";
import { encaixar, gradeDoMes, inicioDaSemana, intervalo, lerRegra, montarRegra, somarDias, textoDaRegra, tituloDoPeriodo, arredondar, HORA, MIN } from "./datas";

const em = (a: number, m: number, d: number, h = 0, mi = 0) => new Date(a, m - 1, d, h, mi).getTime();

describe("datas do calendário", () => {
  it("a grade do mês tem 42 dias e começa no domingo", () => {
    const g = gradeDoMes(em(2026, 12, 15));
    expect(g).toHaveLength(42);
    expect(new Date(g[0]).getDay()).toBe(0);
    expect(new Date(g[0]).getDate()).toBe(29); // 29/11/2026
    expect(g).toContain(em(2026, 12, 31));
  });
  it("semana e intervalos", () => {
    expect(inicioDaSemana(em(2026, 12, 16, 15))).toBe(em(2026, 12, 13));
    expect(intervalo("dia", em(2026, 12, 16, 15))).toEqual([em(2026, 12, 16), em(2026, 12, 17)]);
    expect(somarDias(em(2026, 12, 31, 9), 1)).toBe(em(2027, 1, 1, 9));
  });
  it("títulos", () => {
    expect(tituloDoPeriodo("mes", em(2026, 12, 15))).toBe("Dezembro de 2026");
    expect(tituloDoPeriodo("semana", em(2026, 12, 16))).toBe("13 – 19 de dez de 2026");
    expect(tituloDoPeriodo("semana", em(2026, 12, 30))).toBe("27 de dez – 2 de jan de 2027");
  });
  it("arredonda para 15 minutos", () => {
    expect(arredondar(em(2026, 12, 16, 9, 7))).toBe(em(2026, 12, 16, 9, 0));
    expect(arredondar(em(2026, 12, 16, 9, 8))).toBe(em(2026, 12, 16, 9, 15));
  });
});

describe("encaixe de eventos", () => {
  it("põe os que se sobrepõem lado a lado", () => {
    const b = em(2026, 12, 16, 9);
    const r = encaixar([
      { id: "a", inicio: b, fim: b + 2 * HORA },
      { id: "b", inicio: b + 30 * MIN, fim: b + HORA },
      { id: "c", inicio: b + HORA + 30 * MIN, fim: b + 3 * HORA },
      { id: "d", inicio: b + 5 * HORA, fim: b + 6 * HORA },
    ]);
    const ver = Object.fromEntries(r.map((x) => [x.item.id, [x.coluna, x.colunas]]));
    expect(ver).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2], d: [0, 1] });
  });
});

describe("repetição", () => {
  const ini = em(2026, 12, 16, 9);
  it("monta e lê de volta", () => {
    const r = { freq: "WEEKLY" as const, intervalo: 2, dias: ["WE", "MO"], fim: "vezes" as const, ate: "", vezes: 8 };
    const s = montarRegra(r)!;
    expect(s).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=8");
    expect(lerRegra(s, ini)).toMatchObject({ freq: "WEEKLY", intervalo: 2, dias: ["MO", "WE"], fim: "vezes", vezes: 8 });
    expect(montarRegra({ ...r, freq: "nao" })).toBeNull();
    expect(montarRegra({ ...r, freq: "MONTHLY", intervalo: 1, fim: "data", ate: "2027-06-30" })).toBe("FREQ=MONTHLY;UNTIL=20270630T235959");
  });
  it("descreve em português", () => {
    expect(textoDaRegra(null, ini)).toBe("Não repete");
    expect(textoDaRegra("FREQ=WEEKLY;BYDAY=MO,WE", ini)).toBe("Toda semana (seg, qua)");
    expect(textoDaRegra("FREQ=DAILY;INTERVAL=3;UNTIL=20270110T235959", ini)).toBe("A cada 3 dias, até 10/01/2027");
  });
});