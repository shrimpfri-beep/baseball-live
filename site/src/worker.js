// 야구 라이브 중계 — Cloudflare Worker + Durable Object (경기방 실시간 동기화)
import { DurableObject } from "cloudflare:workers";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Z0-9]{4,12})$/);
    if (m) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("WebSocket only", { status: 426 });
      }
      const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

// 경기방 1개 = Durable Object 1개. 최신 경기 상태를 저장하고 접속한 기기 모두에 전달.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}')
    );
  }

  async fetch() {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ auth: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  peers() {
    const all = this.ctx.getWebSockets();
    const msg = JSON.stringify({ t: "peers", n: all.length });
    for (const w of all) { try { w.send(msg); } catch (e) {} }
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    const a = ws.deserializeAttachment() || {};

    if (m.t === "hello") {
      let pin = await this.ctx.storage.get("pin");
      if (m.role === "ctl") {
        // 첫 컨트롤러가 PIN을 정함. 이후에는 PIN이 맞아야 입력 가능.
        if (!pin && m.pin) { pin = String(m.pin); await this.ctx.storage.put("pin", pin); }
        if (pin && String(m.pin) === pin) a.auth = true;
        else ws.send(JSON.stringify({ t: "err", msg: "PIN이 맞지 않습니다" }));
      }
      ws.serializeAttachment(a);
      const s = await this.ctx.storage.get("state");
      ws.send(s ? `{"t":"state","s":${s}}` : '{"t":"empty"}');
      ws.send(JSON.stringify({ t: "auth", ok: !!a.auth }));
      this.peers();
      return;
    }

    if (m.t === "set") {
      if (!a.auth) { ws.send(JSON.stringify({ t: "err", msg: "입력 권한이 없습니다" })); return; }
      const s = JSON.stringify(m.s);
      if (s.length > 1500000) { ws.send(JSON.stringify({ t: "err", msg: "데이터가 너무 큽니다" })); return; }
      await this.ctx.storage.put("state", s);
      const out = `{"t":"state","s":${s}}`;
      for (const w of this.ctx.getWebSockets()) {
        if (w !== ws) { try { w.send(out); } catch (e) {} }
      }
    }
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(code, reason); } catch (e) {}
    this.peers();
  }

  async webSocketError() { this.peers(); }
}
