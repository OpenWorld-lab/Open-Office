import { describe, expect, it } from "vitest";
import { deDataHora, mover, paraData, paraHora, textoDaRepeticao, textoDoPrazo } from "./datas";

const agora = new Date(2026, 11, 15, 10, 0).getTime(); // terça, 15/12/2026 10:00

describe("prazo", () => {
  it("fala hoje, amanhã, ontem e dia da semana", () => {
    expect(textoDoPrazo(new Date(2026, 11, 15).getTime(), false, agora)).toEqual({ texto: "Hoje", situacao: "hoje" });
    expect(textoDoPrazo(new Date(2026, 11, 16, 14, 30).getTime(), true, agora)).toEqual({ texto: "Amanhã 14:30", situacao: "futura" });
    expect(textoDoPrazo(new Date(2026, 11, 14).getTime(), false, agora)).toEqual({ texto: "Ontem", situacao: "atrasada" });
    expect(textoDoPrazo(new Date(2026, 11, 18).getTime(), false, agora).texto).toBe("Sexta-feira");
    expect(textoDoPrazo(new Date(2027, 0, 30).getTime(), false, agora).texto).toBe("30/01/2027");
  });
  it("com hora, atrasa quando a hora passa; sem hora, só no dia seguinte", () => {
    expect(textoDoPrazo(new Date(2026, 11, 15, 9, 0).getTime(), true, agora).situacao).toBe("atrasada");
    expect(textoDoPrazo(new Date(2026, 11, 15).getTime(), false, agora).situacao).toBe("hoje");
  });
  it("converte os campos de data e hora", () => {
    const ms = deDataHora("2026-12-20", "08:15")!;
    expect([paraData(ms), paraHora(ms)]).toEqual(["2026-12-20", "08:15"]);
    expect(deDataHora("2026-12-20", "")).toBe(new Date(2026, 11, 20).getTime());
    expect(deDataHora("", "08:00")).toBeNull();
  });
});

describe("repetição e ordem", () => {
  it("descreve a repetição", () => {
    expect(textoDaRepeticao("semanal")).toBe("Toda semana");
    expect(textoDaRepeticao("dias:3")).toBe("A cada 3 dias");
    expect(textoDaRepeticao(null)).toBe("");
  });
  it("move um item na lista", () => {
    expect(mover(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(mover(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});