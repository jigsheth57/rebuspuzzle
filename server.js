"use strict";
// Rebus Puzzle server: serves the static game and relays messages between the
// big-screen game and the host's phone (Server-Sent Events + POST). No dependencies.
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const PORT = process.env.PORT || 8000;
const PUBLIC = path.join(__dirname, "public");
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg"
};
const HOST_ACTIONS = new Set(["team1", "team2", "skip", "pause", "begin", "hint1", "hint2", "hint3"]);
const MAX_SESSIONS = 200, MAX_HOSTS = 5, MAX_BODY = 8 * 1024;
const SESSION_TTL = 6 * 3600e3, ORPHAN_TTL = 10 * 60e3;

// code -> { key, state, rev, screen: res|null, hosts: Set<res>, created, screenGone }
const sessions = new Map();

function lanIp() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === "IPv4" && !i.internal) return i.address;
  return null;
}

// Address the phone should use to reach this server.
function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, "");
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim() === "https" ? "https" : "http";
  let host = String(req.headers.host || "");
  if (!/^[\w.\-:\[\]]+$/.test(host)) host = "localhost:" + PORT;
  const m = host.match(/^(.+?)(?::(\d+))?$/);
  if (["localhost", "127.0.0.1", "[::1]"].includes(m[1])) {
    const ip = lanIp();
    if (ip) host = ip + ":" + (m[2] || PORT);
  }
  return proto + "://" + host;
}

function sse(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive", "X-Accel-Buffering": "no"
  });
  res.write(":ok\n\n");
}
const push = (res, obj) => { try { res.write("data: " + JSON.stringify(obj) + "\n\n"); } catch (e) { /* closed */ } };
function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}
function keyOk(s, k) {
  return typeof k === "string" && k.length === s.key.length &&
    crypto.timingSafeEqual(Buffer.from(k), Buffer.from(s.key));
}
const tellScreen = (s, msg) => { if (s.screen) push(s.screen, msg); };
const tellHosts = (s, msg) => s.hosts.forEach(h => push(h, msg));

function endSession(code, notice) {
  const s = sessions.get(code);
  if (!s) return;
  if (notice) tellHosts(s, notice);
  s.hosts.forEach(h => h.end());
  if (s.screen) s.screen.end();
  sessions.delete(code);
}

async function api(req, res, parts, q) {
  const [, kind, code, op] = parts;

  if (req.method === "POST" && kind === "session" && !code) {
    if (sessions.size >= MAX_SESSIONS) return json(res, 503, { error: "busy" });
    const c = crypto.randomBytes(6).toString("base64url");
    sessions.set(c, {
      key: crypto.randomBytes(16).toString("base64url"), state: null, rev: 0,
      screen: null, hosts: new Set(), created: Date.now(), screenGone: Date.now()
    });
    const s = sessions.get(c);
    return json(res, 200, { code: c, key: s.key, hostUrl: baseUrl(req) + "/host.html?c=" + c });
  }

  const s = sessions.get(code);
  if (!s) return json(res, 404, { error: "no such game" });

  if (kind === "screen") {
    if (!keyOk(s, q.get("key"))) return json(res, 403, { error: "forbidden" });
    if (req.method === "GET" && op === "stream") {
      sse(res);
      if (s.screen && s.screen !== res) s.screen.end();
      s.screen = res;
      push(res, { type: "hosts", count: s.hosts.size });
      tellHosts(s, { type: "screen", online: true });
      req.on("close", () => {
        if (s.screen === res) { s.screen = null; s.screenGone = Date.now(); tellHosts(s, { type: "screen", online: false }); }
      });
      return;
    }
    if (req.method === "POST" && op === "state") {
      let st; try { st = await readJson(req); } catch (e) { return json(res, 400, { error: "bad body" }); }
      if (!st || typeof st !== "object" || !Number.isInteger(st.rev)) return json(res, 400, { error: "bad state" });
      if (st.rev > s.rev) { s.rev = st.rev; s.state = st; tellHosts(s, { type: "state", state: st }); }
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && op === "close") {
      endSession(code, { type: "closed" });
      return json(res, 200, { ok: true });
    }
  }

  if (kind === "host") {
    if (req.method === "GET" && op === "stream") {
      if (s.hosts.size >= MAX_HOSTS) return json(res, 429, { error: "too many hosts" });
      sse(res);
      s.hosts.add(res);
      push(res, { type: "screen", online: !!s.screen });
      if (s.state) push(res, { type: "state", state: s.state });
      tellScreen(s, { type: "hosts", count: s.hosts.size });
      req.on("close", () => { s.hosts.delete(res); tellScreen(s, { type: "hosts", count: s.hosts.size }); });
      return;
    }
    if (req.method === "POST" && op === "action") {
      let a; try { a = await readJson(req); } catch (e) { return json(res, 400, { error: "bad body" }); }
      if (!a || !HOST_ACTIONS.has(a.action)) return json(res, 400, { error: "bad action" });
      if (!s.screen) return json(res, 409, { error: "screen offline" });
      tellScreen(s, { type: "action", action: a.action, seq: Number.isInteger(a.seq) ? a.seq : null });
      return json(res, 200, { ok: true });
    }
  }
  json(res, 404, { error: "not found" });
}

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (rel.includes("\0")) { res.writeHead(400); return res.end(); }
  let file = path.join(PUBLIC, path.normalize(rel));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"
      });
      res.end(data);
    });
  });
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts[0] === "api") {
    api(req, res, parts, u.searchParams).catch(() => { if (!res.headersSent) json(res, 500, { error: "server error" }); });
  } else if (req.method === "GET" || req.method === "HEAD") {
    serveStatic(req, res, u.pathname);
  } else {
    res.writeHead(405); res.end();
  }
});

// keep SSE connections alive through proxies; clean up abandoned games
setInterval(() => {
  const now = Date.now();
  for (const [code, s] of sessions) {
    if (now - s.created > SESSION_TTL || (!s.screen && now - s.screenGone > ORPHAN_TTL)) endSession(code, { type: "closed" });
    else { if (s.screen) s.screen.write(":\n\n"); s.hosts.forEach(h => h.write(":\n\n")); }
  }
}, 20e3).unref();

server.listen(PORT, () => {
  console.log("Rebus Puzzle running on port " + PORT);
  const ip = lanIp();
  console.log("  Big screen:  http://localhost:" + PORT);
  if (ip) console.log("  On your network: http://" + ip + ":" + PORT);
});
