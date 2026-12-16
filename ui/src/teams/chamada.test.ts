import { describe, expect, it } from "vitest";
import { conviteValido, temVideo, type Sinal } from "./chamada";

const convite = (extra: Partial<Sinal> = {}): Sinal => ({
  sala: "!s", tipo: "m.call.invite", remetente: "@bia:x", ts: 1000,
  conteudo: { call_id: "c", party_id: "p", version: "1", lifetime: 60000, offer: { type: "offer", sdp: "v=0\r\nm=audio 9\r\n" } }, ...extra,
});

describe("chamada", () => {
  it("vê se a chamada tem vídeo", () => {
    expect(temVideo("v=0\r\nm=audio 9\r\nm=video 9\r\n")).toBe(true);
    expect(temVideo("v=0\r\nm=audio 9\r\n")).toBe(false);
  });
  it("só toca convite de outra pessoa e dentro do prazo", () => {
    expect(conviteValido(convite(), "@ana:x", 5000)).toBe(true);
    expect(conviteValido(convite(), "@ana:x", 70000)).toBe(false);
    expect(conviteValido(convite({ remetente: "@ana:x" }), "@ana:x", 5000)).toBe(false);
    expect(conviteValido(convite({ tipo: "m.call.hangup" }), "@ana:x", 5000)).toBe(false);
  });
});