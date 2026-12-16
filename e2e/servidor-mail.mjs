// Servidor de e-mail de mentira (IMAP + SMTP), só em 127.0.0.1, para o teste de ponta a ponta do Open Mail.
// Guarda tudo na memória; some quando o teste acaba.
import net from "node:net";

const MESES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dataImap = (d) => `${String(d.getDate()).padStart(2, "0")}-${MESES[d.getMonth()]}-${d.getFullYear()} ${d.toTimeString().slice(0, 8)} +0000`;

function tokens(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === " ") { i++; continue; }
    if (s[i] === '"') {
      let j = i + 1, v = "";
      while (j < s.length && s[j] !== '"') { if (s[j] === "\\") j++; v += s[j]; j++; }
      out.push(v); i = j + 1;
    } else if (s[i] === "(") {
      let fundo = 0, j = i;
      do { if (s[j] === "(") fundo++; else if (s[j] === ")") fundo--; j++; } while (fundo > 0 && j < s.length);
      out.push(s.slice(i, j)); i = j;
    } else {
      let j = i;
      while (j < s.length && s[j] !== " ") { if (s[j] === "[") { const k = s.indexOf("]", j); j = k < 0 ? s.length : k + 1; } else j++; }
      out.push(s.slice(i, j)); i = j;
    }
  }
  return out;
}

/** "1:3,7,9:*" → testa se n está no conjunto (* = maior). */
function conjunto(spec, maior) {
  const faixas = spec.split(",").map((p) => {
    const [a, b] = p.split(":").map((x) => (x === "*" ? maior : Number(x)));
    const fim = b === undefined ? a : b;
    return [Math.min(a, fim), Math.max(a, fim)];
  });
  return (n) => faixas.some(([a, b]) => n >= a && n <= b);
}

export async function servidorMail({ usuario = "ana@teste.local", senha = "senha-de-teste" } = {}) {
  const caixas = { INBOX: [], Sent: [], Trash: [], Projetos: [] };
  const especial = { INBOX: "", Sent: " \\Sent", Trash: " \\Trash", Projetos: "" };
  const proximo = { INBOX: 1, Sent: 1, Trash: 1, Projetos: 1 };
  const enviados = [];
  const por = (caixa, bruto, flags = []) => { caixas[caixa].push({ uid: proximo[caixa]++, flags: new Set(flags), bruto: Buffer.from(bruto.replace(/\r?\n/g, "\r\n")), data: new Date() }); };

  const imap = net.createServer((s) => {
    let buf = Buffer.alloc(0);
    let sel = null;
    let literal = null;
    s.on("error", () => {});
    s.write("* OK servidor de teste pronto\r\n");
    s.on("data", (d) => { buf = Buffer.concat([buf, d]); andar(); });
    function andar() {
      for (;;) {
        if (literal) {
          if (buf.length < literal.n + 2) return;
          const dados = buf.subarray(0, literal.n);
          buf = buf.subarray(literal.n + 2);
          const f = literal.fim; literal = null; f(dados);
          continue;
        }
        const i = buf.indexOf("\r\n");
        if (i < 0) return;
        const linha = buf.subarray(0, i).toString("utf8");
        buf = buf.subarray(i + 2);
        comando(linha);
      }
    }
    const caixa = () => caixas[sel] ?? [];
    function buscar(spec, porUid) {
      const c = caixa();
      const maior = porUid ? (c.at(-1)?.uid ?? 0) : c.length;
      const t = conjunto(spec, maior);
      return c.map((m, i) => ({ m, seq: i + 1 })).filter(({ m, seq }) => t(porUid ? m.uid : seq));
    }
    function fetch(lista, pedido) {
      const p = pedido.toUpperCase();
      for (const { m, seq } of lista) {
        const partes = [Buffer.from(`* ${seq} FETCH (UID ${m.uid}`)];
        if (/\bFLAGS\b/.test(p)) partes.push(Buffer.from(` FLAGS (${[...m.flags].join(" ")})`));
        if (p.includes("INTERNALDATE")) partes.push(Buffer.from(` INTERNALDATE "${dataImap(m.data)}"`));
        if (p.includes("RFC822.SIZE")) partes.push(Buffer.from(` RFC822.SIZE ${m.bruto.length}`));
        if (p.includes("[HEADER]")) {
          const fim = m.bruto.indexOf("\r\n\r\n");
          const h = fim < 0 ? m.bruto : m.bruto.subarray(0, fim + 4);
          partes.push(Buffer.from(` BODY[HEADER] {${h.length}}\r\n`), h);
        }
        if (p.includes("BODY.PEEK[]") || p.includes("BODY[]")) {
          partes.push(Buffer.from(` BODY[] {${m.bruto.length}}\r\n`), m.bruto);
          if (p.includes("BODY[]")) m.flags.add("\\Seen");
        }
        partes.push(Buffer.from(")\r\n"));
        s.write(Buffer.concat(partes));
      }
    }
    function expungir(cond) {
      const c = caixa();
      for (let i = c.length - 1; i >= 0; i--) if (cond(c[i])) { c.splice(i, 1); s.write(`* ${i + 1} EXPUNGE\r\n`); }
    }
    function copiar(lista, destino) {
      if (!caixas[destino]) return false;
      for (const { m } of lista) caixas[destino].push({ ...m, uid: proximo[destino]++, flags: new Set(m.flags) });
      return true;
    }
    function comando(linha) {
      const t = tokens(linha);
      const tag = t[0];
      let cmd = (t[1] ?? "").toUpperCase();
      let args = t.slice(2);
      let porUid = false;
      if (cmd === "UID") { porUid = true; cmd = (args[0] ?? "").toUpperCase(); args = args.slice(1); }
      const okk = (txt = "feito") => s.write(`${tag} OK ${txt}\r\n`);
      switch (cmd) {
        case "CAPABILITY": s.write("* CAPABILITY IMAP4rev1 MOVE UIDPLUS\r\n"); return okk();
        case "NOOP": return okk();
        case "LOGIN": return args[0] === usuario && args[1] === senha ? okk("entrou") : s.write(`${tag} NO [AUTHENTICATIONFAILED] usuário ou senha errados\r\n`);
        case "LOGOUT": s.write("* BYE até mais\r\n"); okk(); return s.end();
        case "LIST":
          for (const nome of Object.keys(caixas)) s.write(`* LIST (\\HasNoChildren${especial[nome]}) "/" "${nome}"\r\n`);
          return okk();
        case "SELECT": case "EXAMINE": {
          if (!caixas[args[0]]) return s.write(`${tag} NO essa pasta não existe\r\n`);
          sel = args[0];
          const c = caixa();
          s.write(`* FLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft)\r\n* ${c.length} EXISTS\r\n* 0 RECENT\r\n* OK [UIDVALIDITY 7] ok\r\n* OK [UIDNEXT ${proximo[sel]}] ok\r\n`);
          return okk("[READ-WRITE] aberta");
        }
        case "FETCH": fetch(buscar(args[0], porUid), args.slice(1).join(" ")); return okk();
        case "STORE": {
          const [spec, modo, lista] = args;
          const flags = (lista ?? "").replace(/[()]/g, "").split(" ").filter(Boolean);
          const alvo = buscar(spec, porUid);
          for (const { m } of alvo) {
            if (modo.startsWith("+")) flags.forEach((f) => m.flags.add(f));
            else if (modo.startsWith("-")) flags.forEach((f) => m.flags.delete(f));
            else m.flags = new Set(flags);
          }
          if (!modo.toUpperCase().includes("SILENT")) fetch(alvo, "FLAGS");
          return okk();
        }
        case "COPY": return copiar(buscar(args[0], porUid), args[1]) ? okk() : s.write(`${tag} NO [TRYCREATE] sem essa pasta\r\n`);
        case "MOVE": {
          const alvo = buscar(args[0], porUid);
          if (!copiar(alvo, args[1])) return s.write(`${tag} NO [TRYCREATE] sem essa pasta\r\n`);
          const sair = new Set(alvo.map((x) => x.m));
          expungir((m) => sair.has(m));
          return okk();
        }
        case "EXPUNGE": expungir((m) => m.flags.has("\\Deleted")); return okk();
        case "APPEND": {
          const destino = args[0];
          const flags = args.find((a) => a.startsWith("("))?.replace(/[()]/g, "").split(" ").filter(Boolean) ?? [];
          const n = Number(/\{(\d+)\}$/.exec(linha)?.[1] ?? 0);
          s.write("+ pode mandar\r\n");
          literal = { n, fim: (dados) => { if (!caixas[destino]) return s.write(`${tag} NO sem essa pasta\r\n`); caixas[destino].push({ uid: proximo[destino]++, flags: new Set(flags), bruto: Buffer.from(dados), data: new Date() }); okk(); } };
          return;
        }
        default: return s.write(`${tag} BAD não sei fazer ${cmd}\r\n`);
      }
    }
  });

  const smtp = net.createServer((s) => {
    let buf = "";
    let dados = null;
    let de = "";
    let para = [];
    let auth = null;
    s.on("error", () => {});
    s.write("220 teste ESMTP\r\n");
    const confere = (b64) => { const [, u, p] = Buffer.from(b64, "base64").toString("utf8").split("\0"); return u === usuario && p === senha; };
    s.on("data", (d) => {
      buf += d.toString("latin1");
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const linha = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (dados !== null) {
          if (linha === ".") {
            const bruto = Buffer.from(dados.join("\r\n") + "\r\n", "latin1");
            enviados.push({ de, para, bruto: bruto.toString("utf8") });
            if (para.some((x) => x.toLowerCase() === usuario)) caixas.INBOX.push({ uid: proximo.INBOX++, flags: new Set(), bruto, data: new Date() });
            dados = null; de = ""; para = [];
            s.write("250 recebida\r\n");
          } else dados.push(linha.startsWith("..") ? linha.slice(1) : linha);
          continue;
        }
        if (auth === "plain") { auth = null; s.write(confere(linha) ? "235 ok\r\n" : "535 usuário ou senha errados\r\n"); continue; }
        if (auth === "login-u") { auth = { u: Buffer.from(linha, "base64").toString() }; s.write("334 UGFzc3dvcmQ6\r\n"); continue; }
        if (auth && auth.u !== undefined) { const p = Buffer.from(linha, "base64").toString(); s.write(auth.u === usuario && p === senha ? "235 ok\r\n" : "535 usuário ou senha errados\r\n"); auth = null; continue; }
        const [cmd, ...resto] = linha.split(" ");
        switch (cmd.toUpperCase()) {
          case "EHLO": s.write("250-teste\r\n250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250 SMTPUTF8\r\n"); break;
          case "HELO": s.write("250 teste\r\n"); break;
          case "AUTH":
            if (resto[0]?.toUpperCase() === "PLAIN") { if (resto[1]) s.write(confere(resto[1]) ? "235 ok\r\n" : "535 usuário ou senha errados\r\n"); else { auth = "plain"; s.write("334 \r\n"); } }
            else if (resto[0]?.toUpperCase() === "LOGIN") { auth = "login-u"; s.write("334 VXNlcm5hbWU6\r\n"); }
            else s.write("504 não conheço\r\n");
            break;
          case "MAIL": de = /<([^>]*)>/.exec(linha)?.[1] ?? ""; s.write("250 ok\r\n"); break;
          case "RCPT": para.push(/<([^>]*)>/.exec(linha)?.[1] ?? ""); s.write("250 ok\r\n"); break;
          case "DATA": dados = []; s.write("354 pode mandar\r\n"); break;
          case "NOOP": case "RSET": s.write("250 ok\r\n"); break;
          case "QUIT": s.write("221 tchau\r\n"); s.end(); break;
          default: s.write("502 não sei\r\n");
        }
      }
    });
  });

  const ouvir = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
  const portaImap = await ouvir(imap);
  const portaSmtp = await ouvir(smtp);
  return { usuario, senha, portaImap, portaSmtp, caixas, enviados, por, fechar: () => { imap.close(); smtp.close(); } };
}