import { describe, expect, it } from "vitest";
import { ativos, devoLigar, registrar, VALIDADE, type Presenca } from "./grupo";
import type { Sinal } from "./chamada";

const aviso = (quem: string, acao: string, ts: number): Sinal => ({ sala: "!s", tipo: "org.openworld.call.member", remetente: quem, ts, conteudo: { conf_id: "c1", acao, video: true } });

describe("chamada em grupo", () => {
  it("registra quem entra, continua e sai", () => {
    let l: Presenca[] = [];
    l = registrar(l, aviso("@bia", "entrou", 100));
    l = registrar(l, aviso("@caio", "entrou", 200));
    l = registrar(l, aviso("@bia", "aqui", 900));
    expect(l.find((p) => p.usuario === "@bia")).toMatchObject({ desde: 100, visto: 900 });
    l = registrar(l, aviso("@caio", "saiu", 1000));
    expect(l.map((p) => p.usuario)).toEqual(["@bia"]);
  });
  it("esquece quem parou de avisar", () => {
    const l = registrar([], aviso("@bia", "entrou", 0));
    expect(ativos(l, VALIDADE - 1)).toHaveLength(1);
    expect(ativos(l, VALIDADE + 1)).toHaveLength(0);
  });
  it("quem entrou antes liga para quem chegou", () => {
    const p = (usuario: string, desde: number): Presenca => ({ usuario, desde, visto: desde, confId: "c1", video: true });
    expect(devoLigar(p("@bia", 1), p("@ana", 2))).toBe(true);
    expect(devoLigar(p("@ana", 2), p("@bia", 1))).toBe(false);
    expect(devoLigar(p("@ana", 5), p("@bia", 5))).toBe(true);
    expect(devoLigar(p("@bia", 5), p("@ana", 5))).toBe(false);
  });
});