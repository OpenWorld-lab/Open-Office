// Chamada em grupo em malha: cada pessoa liga direto para cada outra (bom até ~6 pessoas).
// Avisos "entrou/aqui/saiu" vão pela sala (org.openworld.call.member); quem já estava liga para quem chegou.
import { teamsApi } from "./api";
import { Ligacao, type Fase, type Sinal } from "./chamada";

export const TIPO = "org.openworld.call.member";
export const MAXIMO = 6;
export const PULSO = 60_000;
export const VALIDADE = 150_000;

export type Presenca = { usuario: string; desde: number; visto: number; confId: string; video: boolean };
export type Par = { usuario: string; fase: Fase; remoto: MediaStream | null };

/** Atualiza quem está na chamada da sala com um aviso que chegou. */
export function registrar(lista: Presenca[], s: Sinal): Presenca[] {
  const c = s.conteudo ?? {};
  const fora = lista.filter((p) => p.usuario !== s.remetente);
  if (c.acao === "saiu") return fora;
  const antes = lista.find((p) => p.usuario === s.remetente && p.confId === c.conf_id);
  return [...fora, { usuario: s.remetente, confId: c.conf_id, video: !!c.video, desde: c.acao === "entrou" ? s.ts : antes?.desde ?? s.ts, visto: s.ts }];
}

/** Quem continua na chamada (avisou há pouco). */
export function ativos(lista: Presenca[], agora = Date.now()): Presenca[] {
  return lista.filter((p) => agora - p.visto < VALIDADE);
}

/** Quem liga para quem: quem entrou antes liga para quem chegou depois (empate: menor endereço liga). */
export function devoLigar(eu: Presenca, outro: Presenca): boolean {
  return eu.desde < outro.desde || (eu.desde === outro.desde && eu.usuario < outro.usuario);
}

type Ouvintes = { mudou: () => void; aviso: (t: string) => void };

export class Conferencia {
  readonly pares = new Map<string, Ligacao>();
  local: MediaStream | null = null;
  ativo = false;
  private meuDesde: number | null = null;
  private presencas: Presenca[] = [];
  private pulso: ReturnType<typeof setInterval> | undefined;

  constructor(readonly sala: string, readonly confId: string, readonly video: boolean, readonly eu: string, private ouvir: Ouvintes) {}

  private avisar(acao: "entrou" | "aqui" | "saiu") {
    return teamsApi.sinalizar(this.sala, TIPO, { conf_id: this.confId, acao, video: this.video });
  }

  async entrar(presentes: Presenca[]) {
    this.local = await navigator.mediaDevices.getUserMedia({ audio: true, video: this.video });
    this.presencas = presentes;
    this.ativo = true;
    await this.avisar("entrou");
    this.pulso = setInterval(() => void this.avisar("aqui"), PULSO);
    this.ouvir.mudou();
  }

  private novaLigacao(usuario: string, entrada: boolean, convite?: Sinal) {
    const l = new Ligacao(this.sala, this.video, entrada, usuario, {
      fase: (f) => { if (f === "fim" && this.pares.get(usuario) === l) this.pares.delete(usuario); this.ouvir.mudou(); },
      midia: () => this.ouvir.mudou(),
    }, convite, { confId: this.confId, invitee: entrada ? undefined : usuario, local: this.local! });
    this.pares.get(usuario)?.encerrar();
    this.pares.set(usuario, l);
    this.ouvir.mudou();
    return l;
  }

  /** Aviso de presença ou sinal de par que chegou pela sala. */
  async sinal(s: Sinal) {
    const c = s.conteudo ?? {};
    if (s.tipo === TIPO) {
      if (c.conf_id !== this.confId) return;
      this.presencas = registrar(this.presencas, s);
      if (s.remetente === this.eu) {
        if (c.acao === "entrou" && this.meuDesde === null) { this.meuDesde = s.ts; this.ligarParaQuemChegou(); }
        return;
      }
      if (c.acao === "saiu") { this.pares.get(s.remetente)?.encerrar(); this.pares.delete(s.remetente); this.ouvir.mudou(); return; }
      this.ligarParaQuemChegou();
      return;
    }
    if (c.conf_id !== this.confId || !this.ativo) return;
    if (s.tipo === "m.call.invite") {
      if (c.invitee !== this.eu || s.remetente === this.eu) return;
      const l = this.novaLigacao(s.remetente, true, s);
      await l.atender(this.video);
      return;
    }
    for (const l of this.pares.values()) if (l.callId === c.call_id) await l.sinal(s, this.eu);
  }

  private ligarParaQuemChegou() {
    if (!this.ativo || this.meuDesde === null) return;
    const eu: Presenca = { usuario: this.eu, desde: this.meuDesde, visto: Date.now(), confId: this.confId, video: this.video };
    for (const p of ativos(this.presencas)) {
      if (p.usuario === this.eu || this.pares.has(p.usuario) || !devoLigar(eu, p)) continue;
      if (this.pares.size >= MAXIMO - 1) { this.ouvir.aviso(`A chamada em grupo vai até ${MAXIMO} pessoas`); return; }
      void this.novaLigacao(p.usuario, false).ligar();
    }
  }

  lista(): Par[] {
    return [...this.pares.entries()].map(([usuario, l]) => ({ usuario, fase: l.fase, remoto: l.remoto.getTracks().length ? l.remoto : null }));
  }

  mudo(sim: boolean) { this.local?.getAudioTracks().forEach((t) => (t.enabled = !sim)); }
  camera(ligada: boolean) { this.local?.getVideoTracks().forEach((t) => (t.enabled = ligada)); }

  async sair() {
    if (!this.ativo) return;
    this.ativo = false;
    clearInterval(this.pulso);
    await Promise.all([...this.pares.values()].map((l) => l.desligar()));
    this.pares.clear();
    await this.avisar("saiu").catch(() => {});
    this.local?.getTracks().forEach((t) => t.stop());
    this.ouvir.mudou();
  }
}