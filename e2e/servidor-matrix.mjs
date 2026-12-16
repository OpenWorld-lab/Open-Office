// Servidor Matrix de mentira, só na memória, em 127.0.0.1: o mínimo da API de cliente
// para o Open Teams entrar, sincronizar, ler, mandar mensagens e arquivos.
// Não decifra nada: guarda o que chega e devolve na sincronização.
import { createServer } from "node:http";

export async function servidorMatrix({ dominio = "teste.local", usuarios = { ana: "senha-de-teste", bia: "outra-senha" } } = {}) {
  let pos = 0;
  let n = 0;
  const id = (p) => `${p}${++n}x${Math.random().toString(36).slice(2, 8)}:${dominio}`;
  const mxid = (u) => (u.startsWith("@") ? u : `@${u}:${dominio}`);
  const tokens = new Map(); // token -> usuário
  const salas = new Map(); // id -> { id, eventos: [], estado: Map, recibos: Map, alias }
  const dadosConta = new Map(); // usuário -> Map(tipo -> {conteudo, pos})
  const chaves = new Map(); // usuário -> { dispositivo: chaves }
  const midias = new Map();
  const transacoes = new Map();
  const recebidos = []; // tudo que o cliente mandou: { sala, tipo, conteudo, remetente }
  const desconhecidos = new Set();
  let esperando = [];

  const avisar = () => { const w = esperando; esperando = []; w.forEach((f) => f()); };

  function evento(sala, remetente, tipo, conteudo, chaveEstado) {
    const ev = { type: tipo, event_id: `$${++n}e${Math.random().toString(36).slice(2, 10)}`, sender: remetente, origin_server_ts: Date.now(), content: conteudo, unsigned: {}, pos: ++pos };
    if (chaveEstado !== undefined) {
      ev.state_key = chaveEstado;
      const antes = sala.estado.get(`${tipo}|${chaveEstado}`);
      if (antes) ev.unsigned.prev_content = antes.content;
      sala.estado.set(`${tipo}|${chaveEstado}`, ev);
    }
    sala.eventos.push(ev);
    avisar();
    return ev;
  }

  function criarSala(dono, { nome, topico, convidar = [], direta = false, estadoInicial = [], membros = [] } = {}) {
    const sala = { id: id("!"), eventos: [], estado: new Map(), recibos: new Map() };
    salas.set(sala.id, sala);
    evento(sala, dono, "m.room.create", { creator: dono, room_version: "10" }, "");
    evento(sala, dono, "m.room.member", { membership: "join", displayname: dono.slice(1).split(":")[0] }, dono);
    evento(sala, dono, "m.room.power_levels", { users: { [dono]: 100 }, users_default: 0, events_default: 0, state_default: 50, invite: 0 }, "");
    evento(sala, dono, "m.room.join_rules", { join_rule: "invite" }, "");
    evento(sala, dono, "m.room.history_visibility", { history_visibility: "shared" }, "");
    for (const e of estadoInicial) evento(sala, dono, e.type, e.content, e.state_key ?? "");
    if (nome) evento(sala, dono, "m.room.name", { name: nome }, "");
    if (topico) evento(sala, dono, "m.room.topic", { topic: topico }, "");
    for (const m of membros) evento(sala, m, "m.room.member", { membership: "join", displayname: m.slice(1).split(":")[0] }, m);
    for (const u of convidar) evento(sala, dono, "m.room.member", { membership: "invite", is_direct: direta || undefined }, mxid(u));
    return sala;
  }

  const membro = (sala, u) => sala.estado.get(`m.room.member|${u}`)?.content.membership;
  const limpo = ({ pos: _p, ...ev }, sala) => (sala ? { ...ev, room_id: sala.id } : ev);
  const estadoAtual = (sala) => [...sala.estado.values()];
  const naoLidas = (sala, u) => {
    const ate = sala.recibos.get(u) ?? 0;
    return sala.eventos.filter((e) => e.pos > ate && e.sender !== u && (e.type === "m.room.message" || e.type === "m.room.encrypted")).length;
  };

  function sincronia(u, desde) {
    const resp = { next_batch: `s${pos}`, rooms: { join: {}, invite: {}, leave: {} }, account_data: { events: [] }, presence: { events: [] }, to_device: { events: [] },
      device_lists: { changed: [], left: [] }, device_one_time_keys_count: { signed_curve25519: 50 }, device_unused_fallback_key_types: [] };
    for (const sala of salas.values()) {
      const m = membro(sala, u);
      const entrou = sala.estado.get(`m.room.member|${u}`);
      if (m === "join") {
        const nova = desde === 0 || entrou.pos > desde || sala.eventos.find((e) => e.state_key === u && e.pos > desde);
        const linha = nova ? sala.eventos.slice(-30) : sala.eventos.filter((e) => e.pos > desde);
        const recibo = sala.recibos.get(u);
        if (!nova && !linha.length && !(recibo && recibo > desde)) continue;
        const outros = estadoAtual(sala).filter((e) => e.type === "m.room.member" && e.content.membership === "join").map((e) => e.state_key);
        resp.rooms.join[sala.id] = {
          timeline: { events: linha.map((e) => limpo(e)), limited: nova && sala.eventos.length > 30, prev_batch: `p${(linha[0]?.pos ?? pos + 1)}` },
          state: { events: nova ? estadoAtual(sala).filter((e) => !linha.includes(e)).map((e) => limpo(e)) : [] },
          ephemeral: { events: [] }, account_data: { events: [] },
          unread_notifications: { notification_count: naoLidas(sala, u), highlight_count: 0 },
          summary: { "m.joined_member_count": outros.length, "m.invited_member_count": estadoAtual(sala).filter((e) => e.type === "m.room.member" && e.content.membership === "invite").length, "m.heroes": outros.filter((x) => x !== u).slice(0, 5) },
        };
      } else if (m === "invite" && entrou.pos > desde) {
        const tipos = ["m.room.create", "m.room.name", "m.room.join_rules", "m.room.encryption"];
        const despido = estadoAtual(sala).filter((e) => tipos.includes(e.type) || (e.type === "m.room.member" && (e.state_key === u || e.state_key === entrou.sender)));
        resp.rooms.invite[sala.id] = { invite_state: { events: despido.map((e) => ({ type: e.type, state_key: e.state_key, sender: e.sender, content: e.content })) } };
      } else if ((m === "leave" || m === "ban") && entrou.pos > desde) {
        resp.rooms.leave[sala.id] = { timeline: { events: [limpo(entrou)], limited: false }, state: { events: [] } };
      }
    }
    for (const [tipo, { conteudo, pos: p }] of dadosConta.get(u) ?? []) if (p > desde) resp.account_data.events.push({ type: tipo, content: conteudo });
    return resp;
  }

  const corpo = (req) => new Promise((r) => { const b = []; req.on("data", (c) => b.push(c)); req.on("end", () => r(Buffer.concat(b))); });
  const json = (res, cod, obj) => { res.writeHead(cod, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify(obj)); };
  const naoAchei = (res) => json(res, 404, { errcode: "M_NOT_FOUND", error: "não encontrado" });

  const srv = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const p = decodeURIComponent(url.pathname).replace(/^\/_matrix\/(client|media)\/(v3|r0|v1|unstable)/, "/$1");
    const bruto = await corpo(req);
    let b = {};
    try { if (bruto.length && !p.includes("/upload")) b = JSON.parse(bruto.toString()); } catch {}
    const token = (req.headers.authorization ?? "").replace("Bearer ", "") || url.searchParams.get("access_token");
    const u = tokens.get(token);
    const m = (re) => p.match(re);
    let x;

    if (p === "/_matrix/client/versions") return json(res, 200, { versions: ["v1.1", "v1.2", "v1.3", "v1.4", "v1.5", "v1.6", "v1.7", "v1.8", "v1.9", "v1.10", "v1.11"], unstable_features: {} });
    if (p === "/client/login" && req.method === "GET") return json(res, 200, { flows: [{ type: "m.login.password" }] });
    if (p === "/client/login") {
      const nome = (b.identifier?.user ?? b.user ?? "").replace(/^@/, "").split(":")[0];
      if (usuarios[nome] === undefined || usuarios[nome] !== b.password) return json(res, 403, { errcode: "M_FORBIDDEN", error: "Invalid username or password" });
      const t = `tok${++n}`;
      tokens.set(t, mxid(nome));
      return json(res, 200, { user_id: mxid(nome), access_token: t, device_id: `DEV${n}`, home_server: dominio });
    }
    if (!u && !p.includes("/download/") && !p.includes("/thumbnail/")) return json(res, 401, { errcode: "M_UNKNOWN_TOKEN", error: "sem sessão" });
    if (p === "/client/logout") { tokens.delete(token); return json(res, 200, {}); }
    if (p === "/client/account/whoami") return json(res, 200, { user_id: u, device_id: "DEV" });
    if (p === "/client/capabilities") return json(res, 200, { capabilities: {} });
    if (p === "/client/pushrules/" || p === "/client/pushrules") return json(res, 200, { global: {} });
    if ((x = m(/^\/client\/user\/[^/]+\/filter$/))) return json(res, 200, { filter_id: "1" });
    if ((x = m(/^\/client\/user\/[^/]+\/filter\/.+$/))) return json(res, 200, {});
    if ((x = m(/^\/client\/user\/([^/]+)\/account_data\/(.+)$/))) {
      const mapa = dadosConta.get(u) ?? new Map();
      dadosConta.set(u, mapa);
      if (req.method === "PUT") { mapa.set(x[2], { conteudo: b, pos: ++pos }); avisar(); return json(res, 200, {}); }
      return mapa.has(x[2]) ? json(res, 200, mapa.get(x[2]).conteudo) : naoAchei(res);
    }
    if ((x = m(/^\/client\/profile\/([^/]+)/))) return json(res, 200, { displayname: x[1].slice(1).split(":")[0] });
    if (p === "/client/keys/upload") {
      if (b.device_keys) chaves.set(u, { ...(chaves.get(u) ?? {}), [b.device_keys.device_id]: b.device_keys });
      return json(res, 200, { one_time_key_counts: { signed_curve25519: 50 } });
    }
    if (p === "/client/keys/query") {
      const r = { device_keys: {}, failures: {}, master_keys: {}, self_signing_keys: {}, user_signing_keys: {} };
      for (const quem of Object.keys(b.device_keys ?? {})) r.device_keys[quem] = chaves.get(quem) ?? {};
      return json(res, 200, r);
    }
    if (p === "/client/keys/claim") return json(res, 200, { one_time_keys: {}, failures: {} });
    if (p.startsWith("/client/keys/changes")) return json(res, 200, { changed: [], left: [] });
    if (p.startsWith("/client/sendToDevice/")) return json(res, 200, {});
    if (p.startsWith("/client/room_keys/")) return naoAchei(res);
    if (p === "/client/sync") {
      const desde = Number((url.searchParams.get("since") ?? "s0").slice(1)) || 0;
      const espera = Math.min(Number(url.searchParams.get("timeout") ?? 0), 3000);
      let r = sincronia(u, desde);
      const vazio = () => !Object.keys(r.rooms.join).length && !Object.keys(r.rooms.invite).length && !Object.keys(r.rooms.leave).length && !r.account_data.events.length;
      if (desde && vazio() && espera > 0) {
        await new Promise((ok) => { const t = setTimeout(ok, espera); esperando.push(() => { clearTimeout(t); ok(); }); });
        r = sincronia(u, desde);
      }
      return json(res, 200, r);
    }
    if (p === "/client/joined_rooms") return json(res, 200, { joined_rooms: [...salas.values()].filter((s) => membro(s, u) === "join").map((s) => s.id) });
    if (p === "/client/createRoom") {
      const sala = criarSala(u, { nome: b.name, topico: b.topic, convidar: b.invite ?? [], direta: !!b.is_direct, estadoInicial: b.initial_state ?? [] });
      recebidos.push({ sala: sala.id, tipo: "createRoom", conteudo: b, remetente: u });
      return json(res, 200, { room_id: sala.id });
    }
    if ((x = m(/^\/client\/(?:join|rooms)\/([^/]+?)(?:\/join)?$/)) && req.method === "POST") {
      const sala = salas.get(x[1]) ?? [...salas.values()].find((s) => s.alias === x[1]);
      if (!sala) return naoAchei(res);
      evento(sala, u, "m.room.member", { membership: "join", displayname: u.slice(1).split(":")[0] }, u);
      return json(res, 200, { room_id: sala.id });
    }
    if ((x = m(/^\/client\/rooms\/([^/]+)\/(.+)$/))) {
      const sala = salas.get(x[1]);
      if (!sala) return naoAchei(res);
      const resto = x[2];
      let y;
      if (resto === "leave") { evento(sala, u, "m.room.member", { membership: "leave" }, u); return json(res, 200, {}); }
      if (resto === "invite") { evento(sala, u, "m.room.member", { membership: "invite" }, b.user_id); return json(res, 200, {}); }
      if (resto === "members" || resto === "joined_members") return json(res, 200, { chunk: estadoAtual(sala).filter((e) => e.type === "m.room.member").map((e) => limpo(e, sala)) });
      if (resto === "state") return json(res, 200, estadoAtual(sala).map((e) => limpo(e, sala)));
      if ((y = resto.match(/^state\/([^/]+)\/?(.*)$/))) {
        if (req.method === "PUT") { const ev = evento(sala, u, y[1], b, y[2] ?? ""); return json(res, 200, { event_id: ev.event_id }); }
        const ev = sala.estado.get(`${y[1]}|${y[2] ?? ""}`);
        return ev ? json(res, 200, ev.content) : naoAchei(res);
      }
      if ((y = resto.match(/^send\/([^/]+)\/(.+)$/))) {
        const chave = `${u}|${y[2]}`;
        if (transacoes.has(chave)) return json(res, 200, { event_id: transacoes.get(chave) });
        const ev = evento(sala, u, y[1], b);
        transacoes.set(chave, ev.event_id);
        recebidos.push({ sala: sala.id, tipo: y[1], conteudo: b, remetente: u });
        return json(res, 200, { event_id: ev.event_id });
      }
      if ((y = resto.match(/^receipt\/[^/]+\/(.+)$/))) {
        const ev = sala.eventos.find((e) => e.event_id === y[1]);
        if (ev) { sala.recibos.set(u, Math.max(sala.recibos.get(u) ?? 0, ev.pos)); avisar(); }
        return json(res, 200, {});
      }
      if (resto === "read_markers" || resto.startsWith("typing/")) return json(res, 200, {});
      if (resto === "messages") {
        const de = url.searchParams.get("from");
        const ate = de ? Number(de.slice(1)) : pos + 1;
        const limite = Number(url.searchParams.get("limit") ?? 10);
        const antes = sala.eventos.filter((e) => e.pos < ate).reverse();
        const pedaco = antes.slice(0, limite);
        const r = { chunk: pedaco.map((e) => limpo(e, sala)), start: de ?? `p${ate}` };
        if (antes.length > limite) r.end = `p${pedaco[pedaco.length - 1].pos}`;
        return json(res, 200, r);
      }
      if ((y = resto.match(/^event\/(.+)$/))) { const ev = sala.eventos.find((e) => e.event_id === y[1]); return ev ? json(res, 200, limpo(ev, sala)) : naoAchei(res); }
    }
    if (p === "/media/upload" || p === "/client/media/upload") {
      const mid = `m${++n}`;
      midias.set(mid, { dados: bruto, tipo: req.headers["content-type"] ?? "application/octet-stream" });
      return json(res, 200, { content_uri: `mxc://${dominio}/${mid}` });
    }
    if (p === "/media/config" || p === "/client/media/config") return json(res, 200, { "m.upload.size": 50 * 1024 * 1024 });
    if ((x = m(/^\/(?:client|media)\/(?:media\/)?(?:download|thumbnail)\/[^/]+\/([^/]+)/))) {
      const md = midias.get(x[1]);
      if (!md) return naoAchei(res);
      res.writeHead(200, { "content-type": md.tipo });
      return res.end(md.dados);
    }
    desconhecidos.add(`${req.method} ${url.pathname}`);
    return json(res, 200, {});
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const porta = srv.address().port;

  return {
    url: `http://127.0.0.1:${porta}`,
    dominio,
    mxid,
    recebidos,
    desconhecidos,
    /** cria uma sala do jeito que outra pessoa criaria */
    sala: (dono, opcoes) => criarSala(mxid(dono), { ...opcoes, convidar: (opcoes?.convidar ?? []).map(mxid), membros: (opcoes?.membros ?? []).map(mxid) }).id,
    /** outra pessoa manda algo na sala */
    falar: (salaId, quem, conteudo) => evento(salas.get(salaId), mxid(quem), "m.room.message", typeof conteudo === "string" ? { msgtype: "m.text", body: conteudo } : conteudo),
    /** outra pessoa manda um evento qualquer (ex.: sinais de chamada) */
    evento: (salaId, quem, tipo, conteudo) => evento(salas.get(salaId), mxid(quem), tipo, conteudo),
    midia: (dados, tipo) => { const mid = `m${++n}`; midias.set(mid, { dados, tipo }); return `mxc://${dominio}/${mid}`; },
    salas,
    fechar: () => { avisar(); srv.closeAllConnections?.(); srv.close(); },
  };
}