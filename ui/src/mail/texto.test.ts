import { describe, expect, it } from "vitest";
import { assuntoEncaminhar, assuntoResposta, citar, nomeCurto, paginaSegura, partes, responderTodos, separar, textoDoHtml } from "./texto";

describe("texto do mail", () => {
  it("separa endereços e nomes", () => {
    expect(partes("Bia Souza <bia@x.com>")).toEqual({ nome: "Bia Souza", email: "bia@x.com" });
    expect(separar('"Souza, Bia" <bia@x.com>, caio@x.com')).toEqual(['"Souza, Bia" <bia@x.com>', "caio@x.com"]);
    expect(nomeCurto("Bia <bia@x.com>, caio@x.com")).toBe("Bia");
  });
  it("assuntos de resposta não empilham", () => {
    expect(assuntoResposta("Re: RES: Relatório")).toBe("Re: Relatório");
    expect(assuntoEncaminhar("Fwd: Relatório")).toBe("Enc: Relatório");
  });
  it("responder a todos tira eu e repetidos", () => {
    expect(responderTodos("Bia <bia@x.com>", "ana@x.com, caio@x.com", "bia@x.com, Dani <dani@x.com>", "ana@x.com")).toEqual({ para: "Bia <bia@x.com>", cc: "caio@x.com, Dani <dani@x.com>" });
  });
  it("cita e tira texto do HTML", () => {
    expect(citar("oi\n> antes", "Bia", 0)).toContain("> oi\n>> antes");
    expect(textoDoHtml("<p>Olá&nbsp;<b>mundo</b></p><script>x()</script>")).toBe("Olá mundo");
  });
  it("a página da mensagem bloqueia o que vem de fora", () => {
    const p = paginaSegura("<p><img src='https://rastreio.exemplo/x.gif'></p>");
    expect(p).toContain("default-src 'none'; img-src data:");
    expect(paginaSegura("<html><head><title>x</title></head><body>a</body></html>")).toMatch(/<head><meta http-equiv="Content-Security-Policy"/);
  });
});