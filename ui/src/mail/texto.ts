/** Ajudas de texto do Open Mail: nomes, assuntos de resposta, citação. */

/** "Bia Souza <bia@x.com>" → { nome: "Bia Souza", email: "bia@x.com" } */
export function partes(endereco: string): { nome: string; email: string } {
  const m = endereco.trim().match(/^(.*?)\s*<([^>]+)>$/);
  if (m) return { nome: m[1].replace(/^"|"$/g, "").trim() || m[2], email: m[2].trim() };
  return { nome: endereco.trim(), email: endereco.trim() };
}

/** Separa uma lista "a, B <b@x>" em endereços (vírgula dentro de aspas não corta). */
export function separar(lista: string): string[] {
  const out: string[] = [];
  let atual = "";
  let aspas = false;
  for (const ch of lista) {
    if (ch === '"') aspas = !aspas;
    if ((ch === "," || ch === ";") && !aspas) { if (atual.trim()) out.push(atual.trim()); atual = ""; }
    else atual += ch;
  }
  if (atual.trim()) out.push(atual.trim());
  return out;
}

/** O nome que aparece na lista: só o primeiro remetente, sem o e-mail. */
export function nomeCurto(lista: string): string {
  const p = separar(lista)[0];
  return p ? partes(p).nome : "(sem remetente)";
}

const PREFIXO = /^\s*((re|res|fw|fwd|enc|rv|tr)\s*:\s*)+/i;

export function assuntoResposta(assunto: string): string {
  return "Re: " + assunto.replace(PREFIXO, "").trim();
}

export function assuntoEncaminhar(assunto: string): string {
  return "Enc: " + assunto.replace(PREFIXO, "").trim();
}

/** Para quem vai "responder a todos": o remetente, mais os outros, menos eu e repetidos. */
export function responderTodos(de: string, para: string, cc: string, eu: string): { para: string; cc: string } {
  const visto = new Set<string>([eu.toLowerCase()]);
  const pega = (l: string) => separar(l).filter((x) => {
    const e = partes(x).email.toLowerCase();
    if (visto.has(e)) return false;
    visto.add(e);
    return true;
  });
  return { para: pega(de).join(", "), cc: [...pega(para), ...pega(cc)].join(", ") };
}

export function dataLonga(seg: number): string {
  return new Date(seg * 1000).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Data curta da lista: hora se for hoje, dia e mês se for este ano, senão a data inteira. */
export function dataCurta(seg: number, agora = Date.now()): string {
  const d = new Date(seg * 1000);
  const h = new Date(agora);
  if (d.toDateString() === h.toDateString()) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.getFullYear() === h.getFullYear()) return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
  return d.toLocaleDateString("pt-BR");
}

/** Texto da mensagem original, citado com ">" embaixo da resposta. */
export function citar(texto: string, de: string, data: number): string {
  const linhas = texto.replace(/\r\n/g, "\n").trimEnd().split("\n").map((l) => (l.startsWith(">") ? ">" + l : "> " + l));
  return `\n\nEm ${dataLonga(data)}, ${de} escreveu:\n${linhas.join("\n")}`;
}

export function textoEncaminhado(texto: string, de: string, para: string, data: number, assunto: string): string {
  return `\n\n---------- Mensagem encaminhada ----------\nDe: ${de}\nData: ${dataLonga(data)}\nAssunto: ${assunto}\nPara: ${para}\n\n${texto.trimEnd()}`;
}

/** Tira o texto de um HTML (mensagem sem parte em texto puro), para citar na resposta. */
export function textoDoHtml(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Página do HTML da mensagem: sem scripts (o iframe não roda nada) e com imagens de fora bloqueadas. */
export function paginaSegura(html: string): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;
  const base = `<base target="_blank"><style>body{margin:0;padding:4px 2px;font:14px/1.5 system-ui,sans-serif;color:#1b1b1b;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}</style>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + csp + base) : `<!doctype html><html><head>${csp}${base}</head><body>${html}</body></html>`;
}