// Chamada 1:1 pelo padrão de chamadas do Matrix (m.call.*, versão 1) sobre WebRTC.
// O sinal vai e volta pela sala; mídia vai direto entre os dois (ou pelo TURN do servidor).
import { teamsApi } from "./api";

export type Fase = "tocando" | "chamando" | "conectando" | "em-curso" | "fim";
export type Sinal = { sala: string; tipo: string; remetente: string; ts: number; conteudo: Record<string, any> };

export const VIDA = 60_000;
export const temVideo = (sdp: string) => /\bm=video\b/.test(sdp);
const novoId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Convite que merece tocar: de outra pessoa, ainda dentro do prazo. */
export function conviteValido(s: Sinal, eu: string, agora = Date.now()): boolean {
  if (s.tipo !== "m.call.invite" || s.remetente === eu || !s.conteudo?.offer?.sdp) return false;
  const vida = Number(s.conteudo.lifetime ?? VIDA);
  return agora - s.ts < vida;
}

/** Numa chamada em grupo, cada par tem sua ligação, todas com o mesmo microfone/câmera. */
export type Grupo = { confId: string; invitee?: string; local: MediaStream };

type Ouvintes = {
  fase: (f: Fase, motivo?: string) => void;
  midia: (local: MediaStream | null, remoto: MediaStream) => void;
};

export class Ligacao {
  readonly callId: string;
  readonly partyId = novoId();
  readonly remoto = new MediaStream();
  local: MediaStream | null = null;
  outroParty: string | null = null;
  fase: Fase;
  private pc: RTCPeerConnection | null = null;
  private oferta: string | null = null;
  private pendentes: RTCIceCandidateInit[] = [];
  private saindo: RTCIceCandidateInit[] = [];
  private envio: ReturnType<typeof setTimeout> | undefined;
  private prazo: ReturnType<typeof setTimeout> | undefined;
  private sinalEnviado = false;

  constructor(
    readonly sala: string,
    readonly video: boolean,
    readonly entrada: boolean,
    readonly outro: string,
    private ouvir: Ouvintes,
    convite?: Sinal,
    readonly grupo?: Grupo,
  ) {
    this.callId = convite?.conteudo.call_id ?? novoId();
    this.fase = entrada ? "tocando" : "chamando";
    if (convite) {
      this.oferta = convite.conteudo.offer.sdp;
      this.outroParty = convite.conteudo.party_id ?? null;
      const resta = Number(convite.conteudo.lifetime ?? VIDA) - (Date.now() - convite.ts);
      this.prazo = setTimeout(() => this.encerrar("Chamada perdida"), Math.max(resta, 1000));
    }
  }

  private mandar(tipo: string, extra: Record<string, unknown>) {
    const g = this.grupo ? { conf_id: this.grupo.confId, ...(tipo === "m.call.invite" && this.grupo.invitee ? { invitee: this.grupo.invitee } : {}) } : {};
    return teamsApi.sinalizar(this.sala, tipo, { call_id: this.callId, party_id: this.partyId, version: "1", ...g, ...extra });
  }

  private mudar(f: Fase, motivo?: string) {
    this.fase = f;
    this.ouvir.fase(f, motivo);
  }

  private async montar(video: boolean) {
    const turn = await teamsApi.turn().catch(() => null);
    const iceServers: RTCIceServer[] = turn?.uris.length ? [{ urls: turn.uris, username: turn.usuario, credential: turn.senha }] : [];
    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    this.local = this.grupo?.local ?? (await navigator.mediaDevices.getUserMedia({ audio: true, video }));
    for (const t of this.local.getTracks()) pc.addTrack(t, this.local);
    pc.ontrack = (e) => { if (!this.remoto.getTracks().includes(e.track)) this.remoto.addTrack(e.track); this.ouvir.midia(this.local, this.remoto); };
    pc.onicecandidate = (e) => {
      if (!this.sinalEnviado) return; // antes do convite/resposta, vão dentro do SDP
      this.saindo.push(e.candidate ? e.candidate.toJSON() : { candidate: "", sdpMid: null, sdpMLineIndex: null });
      clearTimeout(this.envio);
      this.envio = setTimeout(() => { const c = this.saindo.splice(0); if (c.length) void this.mandar("m.call.candidates", { candidates: c }); }, 300);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") { clearTimeout(this.prazo); this.mudar("em-curso"); }
      if (pc.connectionState === "failed") void this.desligar("A conexão caiu", "ice_failed");
    };
    this.ouvir.midia(this.local, this.remoto);
    return pc;
  }

  private async juntarCandidatos(pc: RTCPeerConnection) {
    if (pc.iceGatheringState === "complete") return;
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, 2000);
      pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); ok(); } });
    });
  }

  private async aplicarPendentes() {
    for (const c of this.pendentes.splice(0)) await this.pc?.addIceCandidate(c.candidate ? c : undefined).catch(() => {});
  }

  /** Quem liga: pega câmera/microfone e manda o convite. */
  async ligar() {
    try {
      const pc = await this.montar(this.video);
      await pc.setLocalDescription(await pc.createOffer());
      await this.juntarCandidatos(pc);
      await this.mandar("m.call.invite", { lifetime: VIDA, offer: { type: "offer", sdp: pc.localDescription!.sdp } });
      this.sinalEnviado = true;
      this.prazo = setTimeout(() => void this.desligar("Ninguém atendeu", "invite_timeout"), VIDA);
    } catch (e) {
      this.encerrar(erroDeMidia(e));
    }
  }

  /** Quem recebe: atende (com vídeo só se a chamada for de vídeo e a pessoa quiser). */
  async atender(comVideo = this.video) {
    if (this.fase !== "tocando" || !this.oferta) return;
    clearTimeout(this.prazo);
    this.mudar("conectando");
    try {
      const pc = await this.montar(comVideo);
      await pc.setRemoteDescription({ type: "offer", sdp: this.oferta });
      await this.aplicarPendentes();
      await pc.setLocalDescription(await pc.createAnswer());
      await this.juntarCandidatos(pc);
      await this.mandar("m.call.answer", { answer: { type: "answer", sdp: pc.localDescription!.sdp } });
      this.sinalEnviado = true;
    } catch (e) {
      await this.desligar(erroDeMidia(e), "user_media_failed");
    }
  }

  async recusar() {
    if (this.fase !== "tocando") return;
    await this.mandar("m.call.reject", {}).catch(() => {});
    this.encerrar();
  }

  async desligar(motivo?: string, razao = "user_hangup") {
    if (this.fase === "fim") return;
    await this.mandar("m.call.hangup", { reason: razao }).catch(() => {});
    this.encerrar(motivo);
  }

  /** Sinal que chegou pela sala para esta chamada. */
  async sinal(s: Sinal, eu: string) {
    const c = s.conteudo;
    if (c.call_id !== this.callId || c.party_id === this.partyId) return;
    const meu = s.remetente === eu; // outro aparelho meu
    switch (s.tipo) {
      case "m.call.answer":
        if (meu) { if (this.entrada) this.encerrar("Atendida em outro aparelho"); return; }
        if (this.entrada || this.outroParty || !this.pc) return;
        this.outroParty = c.party_id;
        clearTimeout(this.prazo);
        this.mudar("conectando");
        await this.pc.setRemoteDescription({ type: "answer", sdp: c.answer.sdp });
        await this.aplicarPendentes();
        await this.mandar("m.call.select_answer", { selected_party_id: c.party_id });
        break;
      case "m.call.select_answer":
        if (this.entrada && c.selected_party_id !== this.partyId) this.encerrar("Atendida em outro aparelho");
        break;
      case "m.call.candidates":
        if (meu) return;
        for (const k of c.candidates ?? []) {
          if (this.pc?.remoteDescription) await this.pc.addIceCandidate(k.candidate ? k : undefined).catch(() => {});
          else this.pendentes.push(k);
        }
        break;
      case "m.call.reject":
        if (!this.entrada) this.encerrar("Recusou a chamada");
        else if (meu) this.encerrar("Recusada em outro aparelho");
        break;
      case "m.call.hangup":
        this.encerrar(this.fase === "tocando" ? "Chamada perdida" : "Chamada encerrada");
        break;
    }
  }

  mudo(sim: boolean) { this.local?.getAudioTracks().forEach((t) => (t.enabled = !sim)); }
  camera(ligada: boolean) { this.local?.getVideoTracks().forEach((t) => (t.enabled = ligada)); }

  encerrar(motivo?: string) {
    if (this.fase === "fim") return;
    clearTimeout(this.prazo);
    clearTimeout(this.envio);
    if (!this.grupo) this.local?.getTracks().forEach((t) => t.stop());
    this.pc?.close();
    this.mudar("fim", motivo);
  }
}

function erroDeMidia(e: unknown): string {
  const n = (e as { name?: string })?.name;
  if (n === "NotAllowedError") return "Sem permissão para usar o microfone ou a câmera";
  if (n === "NotFoundError") return "Não achei microfone ou câmera neste computador";
  return String(e);
}

/** Toque de chamada: dois bipes a cada 2 segundos, sem arquivo de som. */
export function tocar(): () => void {
  let ctx: AudioContext | null = null;
  try { ctx = new AudioContext(); } catch { return () => {}; }
  const bipe = (quando: number) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.0001, quando);
    g.gain.exponentialRampToValueAtTime(0.15, quando + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, quando + 0.35);
    o.connect(g).connect(ctx!.destination);
    o.start(quando);
    o.stop(quando + 0.4);
  };
  const vez = () => { const t = ctx!.currentTime; bipe(t); bipe(t + 0.5); };
  vez();
  const i = setInterval(vez, 2000);
  return () => { clearInterval(i); void ctx?.close(); };
}