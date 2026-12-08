// 야구 라이브 중계 — Cloudflare Worker + Durable Object
// - 사이트 암호: Cloudflare 비밀값 SITE_PASSWORD 가 있으면 사이트 전체를 잠금 (없으면 누구나 열림)
// - 경기방 실시간 동기화: /ws/<방코드>
// - 설정 저장: /__settings (암호가 설정돼 있을 때만)
import { DurableObject } from "cloudflare:workers";

const COOKIE = "bb_auth";
const MAX_FAIL = 10;            // 10분에 10번 틀리면 잠시 막음
const FAIL_WINDOW = 10 * 60 * 1000;

async function tokenOf(pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("bbcast-auth-v1"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function cookieOf(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : "";
}
function setCookie(url, token, maxAge) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;
}
const json = (o, status = 200, headers = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

const LOGIN_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>⚾ 야구 라이브 중계 — 암호</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0d1117;color:#e6edf3;font-family:-apple-system,"Malgun Gothic","Apple SD Gothic Neo",sans-serif}
form{background:#161b22;border:1px solid #30363d;border-radius:16px;padding:28px;width:min(340px,88vw);display:flex;flex-direction:column;gap:12px}
h1{margin:0;font-size:20px}p{margin:0;color:#8b949e;font-size:13px;line-height:1.5}
input{font:inherit;font-size:22px;letter-spacing:.2em;text-align:center;background:#0d1117;border:1px solid #30363d;color:#fff;border-radius:10px;padding:12px}
button{font:inherit;font-size:17px;font-weight:800;background:#196c2e;border:1px solid #238636;color:#fff;border-radius:10px;padding:12px;cursor:pointer}
#m{color:#ff7b72;min-height:1.2em}</style></head><body>
<form id="f"><h1>⚾ 야구 라이브 중계</h1><p>사이트 암호를 입력하세요. 이 기기에서는 1년 동안 다시 묻지 않습니다.</p>
<input id="pw" type="password" inputmode="numeric" autocomplete="current-password" autofocus aria-label="사이트 암호">
<button>들어가기</button><p id="m"></p></form>
<script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();const m=document.getElementById('m'),pw=document.getElementById('pw');m.textContent='확인 중…';
try{const r=await fetch('/__auth/login',{method:'POST',headers:{'Content-Type':'text/plain'},body:pw.value});const j=await r.json();
if(j.ok)return location.reload();m.textContent=j.msg||'암호가 맞지 않습니다';pw.select()}catch(x){m.textContent='연결 오류 — 다시 시도하세요'}}</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pw = env.SITE_PASSWORD ? String(env.SITE_PASSWORD) : "";
    const token = pw ? await tokenOf(pw) : "";
    let authed = !pw || same(cookieOf(request, COOKIE), token);

    // ---- 로그인·로그아웃·열쇠 ----
    if (url.pathname === "/__auth/login" && request.method === "POST") {
      if (!pw) return json({ ok: true });
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      const rl = env.ROOM.get(env.ROOM.idFromName("auth:" + ip));
      const st = await (await rl.fetch("https://do/__rl")).json();
      if (st.blocked) return json({ ok: false, msg: `너무 많이 틀렸습니다. ${Math.ceil(st.wait / 60000)}분 뒤에 다시 시도하세요` }, 429);
      const given = (await request.text()).trim().slice(0, 200);
      if (same(given, pw)) {
        await rl.fetch("https://do/__rl", { method: "DELETE" });
        return json({ ok: true }, 200, { "Set-Cookie": setCookie(url, token, 31536000) });
      }
      await rl.fetch("https://do/__rl", { method: "POST" });
      await new Promise((r) => setTimeout(r, 700));
      return json({ ok: false, msg: "암호가 맞지 않습니다" }, 401);
    }
    if (url.pathname === "/__auth/logout") {
      return json({ ok: true }, 200, { "Set-Cookie": setCookie(url, "", 0) });
    }
    if (url.pathname === "/__auth/status") {
      // 로그인한 기기에만 열쇠(휴대폰·OBS 링크용)를 알려줌
      return json({ enabled: !!pw, authed, key: pw && authed ? token : "" });
    }
    // 링크에 ?key=열쇠 가 붙어 있으면 이 기기를 로그인 상태로 만들고 주소에서 열쇠를 지움 (#뒤는 브라우저가 유지)
    if (pw && url.searchParams.has("key")) {
      const ok = same(url.searchParams.get("key"), token);
      url.searchParams.delete("key");
      if (ok) return new Response(null, { status: 302, headers: { Location: url.pathname + url.search, "Set-Cookie": setCookie(url, token, 31536000), "Cache-Control": "no-store" } });
    }

    if (!authed) {
      if (url.pathname.startsWith("/ws/") || url.pathname.startsWith("/__")) return new Response("암호가 필요합니다", { status: 401 });
      return new Response(LOGIN_HTML, { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }

    // ---- 짧은 주소: /cam (휴대폰 카메라) · /m (휴대폰 기록) — 휴대폰 주소창에 바로 입력 ----
    const SHORT = { "/cam": "cam", "/m": "m" };
    if (SHORT[url.pathname]) {
      const q = url.searchParams.toString();
      return new Response(null, { status: 302, headers: { Location: "/#" + SHORT[url.pathname] + (q ? "?" + q : ""), "Cache-Control": "no-store" } });
    }

    // ---- 설정 저장 ----
    if (url.pathname === "/__settings") {
      if (!pw) return json({ ok: false, msg: "사이트 암호(SITE_PASSWORD)를 먼저 설정해야 서버 저장을 쓸 수 있습니다" }, 403);
      const stub = env.ROOM.get(env.ROOM.idFromName("__settings__"));
      return stub.fetch(new Request("https://do/__settings", { method: request.method, body: request.method === "PUT" ? await request.text() : undefined }));
    }

    // ---- 경기방 ----
    const m = url.pathname.match(/^\/ws\/([A-Z0-9]{4,12})$/);
    if (m) {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket only", { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request);
    }
    const res = await env.ASSETS.fetch(request);
    if (!pw) return res;
    const h = new Headers(res.headers);
    h.set("Cache-Control", "private, no-store");
    return new Response(res.body, { status: res.status, headers: h });
  },
};

// Durable Object 1개 = 경기방 1개 (또는 설정 저장소 / 로그인 시도 카운터)
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/__rl") {
      const now = Date.now();
      let f = (await this.ctx.storage.get("fails")) || [];
      f = f.filter((t) => now - t < FAIL_WINDOW);
      if (request.method === "POST") { f.push(now); await this.ctx.storage.put("fails", f); }
      else if (request.method === "DELETE") { await this.ctx.storage.delete("fails"); f = []; }
      const blocked = f.length >= MAX_FAIL;
      return json({ blocked, wait: blocked ? FAIL_WINDOW - (now - f[0]) : 0 });
    }
    if (path === "/__settings") {
      if (request.method === "PUT") {
        const body = await request.text();
        if (body.length > 1000000) return json({ ok: false, msg: "설정이 너무 큽니다" }, 413);
        try { JSON.parse(body); } catch (e) { return json({ ok: false, msg: "잘못된 데이터" }, 400); }
        const at = Date.now();
        await this.ctx.storage.put("settings", body);
        await this.ctx.storage.put("at", at);
        return json({ ok: true, at });
      }
      const s = await this.ctx.storage.get("settings");
      const at = await this.ctx.storage.get("at");
      return new Response(`{"ok":true,"at":${at || 0},"data":${s || "null"}}`, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ auth: false, id: crypto.randomUUID().slice(0, 8) });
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
      a.role = m.role === "ctl" ? "ctl" : m.role === "cam" ? "cam" : "view";
      a.studio = a.role === "ctl" && !!m.studio;
      if (a.role === "ctl") {
        // 첫 컨트롤러가 PIN을 정함. 이후에는 PIN이 맞아야 입력 가능.
        if (!pin && m.pin) { pin = String(m.pin); await this.ctx.storage.put("pin", pin); }
        if (pin && String(m.pin) === pin) a.auth = true;
        else ws.send(JSON.stringify({ t: "err", msg: "PIN이 맞지 않습니다" }));
      } else if (a.role === "cam") {
        // 휴대폰 카메라: 방을 만든 컨트롤러의 PIN이 맞아야 영상 신호를 주고받을 수 있음 (경기 기록은 못 바꿈)
        if (pin && String(m.pin) === pin) a.auth = true;
        else ws.send(JSON.stringify({ t: "err", msg: pin ? "PIN이 맞지 않습니다" : "경기방이 아직 없습니다 — 기록 컨트롤에서 먼저 만드세요" }));
      }
      ws.serializeAttachment(a);
      if (a.role !== "cam") {
        const s = await this.ctx.storage.get("state");
        ws.send(s ? `{"t":"state","s":${s}}` : '{"t":"empty"}');
      }
      ws.send(JSON.stringify({ t: "auth", ok: !!a.auth, id: a.id }));
      // 스튜디오가 새로 들어오면 휴대폰 카메라들에게 다시 연결하라고 알림
      if (a.studio && a.auth) this.relay(a, { type: "studio-hello" }, (b) => b.role === "cam");
      this.peers();
      return;
    }

    if (m.t === "sig") {
      // 휴대폰 카메라 ↔ 방송 스튜디오 WebRTC 신호 중계 (영상 자체는 서버를 거치지 않음)
      if (!a.auth || (a.role !== "cam" && !a.studio)) return;
      const raw = JSON.stringify(m.data || {});
      if (raw.length > 64000) return;
      if (m.to) this.relay(a, m.data, (b) => b.id === m.to);
      else this.relay(a, m.data, a.role === "cam" ? (b) => b.studio : (b) => b.role === "cam");
      return;
    }

    if (m.t === "set") {
      if (!a.auth || a.role !== "ctl") { ws.send(JSON.stringify({ t: "err", msg: "입력 권한이 없습니다" })); return; }
      const s = JSON.stringify(m.s);
      if (s.length > 1500000) { ws.send(JSON.stringify({ t: "err", msg: "데이터가 너무 큽니다" })); return; }
      await this.ctx.storage.put("state", s);
      const out = `{"t":"state","s":${s}}`;
      for (const w of this.ctx.getWebSockets()) {
        if (w === ws) continue;
        const b = w.deserializeAttachment() || {};
        if (b.role === "cam") continue;
        try { w.send(out); } catch (e) {}
      }
    }
  }

  relay(from, data, match) {
    const out = JSON.stringify({ t: "sig", from: from.id, data });
    for (const w of this.ctx.getWebSockets()) {
      const b = w.deserializeAttachment() || {};
      if (b.id === from.id || !b.auth || !match(b)) continue;
      try { w.send(out); } catch (e) {}
    }
  }

  async webSocketClose(ws, code, reason) {
    const a = ws.deserializeAttachment() || {};
    try { ws.close(code, reason); } catch (e) {}
    if (a.role === "cam" && a.auth) this.relay(a, { type: "bye" }, (b) => b.studio);
    this.peers();
  }

  async webSocketError() { this.peers(); }
}
