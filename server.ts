// BUGUN MEDIA sayti: sahifalarni beradi, arizani avval diskka yozadi, keyin botga yuboradi.
// Bot serveri javob bermasa, ariza yo'qolmaydi: yetib borguncha qayta uriladi.
// Env: LEAD_URL (bot serveri manzili), DATA_DIR (doimiy disk), PORT
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const PUB = join(import.meta.dir, "public");
const DATA = Bun.env.DATA_DIR || "/data";
const LEAD_URL = Bun.env.LEAD_URL || "";
const RETRY = (Bun.env.RETRY_MS || "5000,15000,60000,300000").split(",").map(Number);
mkdirSync(DATA, { recursive: true });
const LOG = join(DATA, "arizalar.jsonl");
const SENT = join(DATA, "yuborilgan.log");

// ---------- sahifalar ----------
const TYPE: Record<string, string> = {
  html: "text/html; charset=utf-8", png: "image/png", jpg: "image/jpeg", mp4: "video/mp4", txt: "text/plain; charset=utf-8", ico: "image/png", woff2: "font/woff2", webp: "image/webp", js: "text/javascript; charset=utf-8", m3u8: "application/vnd.apple.mpegurl", m4s: "video/iso.segment",
};
type Asset = { path: string; type: string; size: number; etag: string; raw?: Uint8Array; gz?: Uint8Array };
const assets = new Map<string, Asset>();
(function walk(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const ext = f.split(".").pop()!;
    const url = "/" + relative(PUB, p).replaceAll("\\", "/");
    const a: Asset = { path: p, type: TYPE[ext] || "application/octet-stream", size: statSync(p).size, etag: "" };
    // video bo'laklari xotiraga olinmaydi, diskdan beriladi
    if (ext === "mp4" || ext === "m4s") { a.etag = `"${a.size.toString(36)}-${Bun.hash(url).toString(36)}"`; assets.set(url, a); continue; }
    const buf = readFileSync(p);
    a.etag = `"${Bun.hash(buf).toString(36)}"`;
    a.raw = buf;
    if (["html", "txt", "js", "m3u8"].includes(ext)) a.gz = Bun.gzipSync(buf, { level: 9 });
    assets.set(url, a);
    if (url === "/index.html") assets.set("/", a);
    else if (ext === "html") assets.set(url.slice(0, -5), a);
  }
})(PUB);

const SAFE = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

function serve(req: Request, path: string): Response {
  let a = assets.get(path);
  if (!a && path.length > 1 && path.endsWith("/")) a = assets.get(path.slice(0, -1));
  if (!a) return new Response(notFound, { status: 404, headers: { ...SAFE, "Content-Type": TYPE.html } });
  const h: Record<string, string> = {
    ...SAFE, "Content-Type": a.type, ETag: a.etag,
    "Cache-Control": a.type.startsWith("text/html") ? "no-cache" : "public, max-age=2592000",
  };
  if (req.headers.get("if-none-match")?.includes(a.etag)) return new Response(null, { status: 304, headers: h });
  const head = req.method === "HEAD";
  if (!a.raw) {
    h["Accept-Ranges"] = "bytes";
    const m = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (m && (m[1] || m[2])) {
      let s = m[1] ? +m[1] : Math.max(0, a.size - +m[2]!);
      const e = m[1] && m[2] ? Math.min(+m[2], a.size - 1) : a.size - 1;
      if (s > e) return new Response(null, { status: 416, headers: { ...h, "Content-Range": `bytes */${a.size}` } });
      h["Content-Range"] = `bytes ${s}-${e}/${a.size}`;
      h["Content-Length"] = String(e - s + 1);
      return new Response(head ? null : Bun.file(a.path).slice(s, e + 1), { status: 206, headers: h });
    }
    h["Content-Length"] = String(a.size);
    return new Response(head ? null : Bun.file(a.path), { headers: h });
  }
  if (a.gz && /\bgzip\b/.test(req.headers.get("accept-encoding") || "")) {
    h["Content-Encoding"] = "gzip"; h["Vary"] = "Accept-Encoding";
    return new Response(head ? null : a.gz, { headers: h });
  }
  return new Response(head ? null : a.raw, { headers: h });
}
const notFound = `<!DOCTYPE html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sahifa topilmadi</title><body style="font:18px/1.5 system-ui;margin:0;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px"><div><h1 style="font-size:30px;margin:0 0 10px">Bu sahifa yo'q</h1><p><a href="/" style="color:#000;font-weight:700">Bosh sahifaga o'tish</a></p></div>`;

// ---------- reklama reelslari: Meta videoni shu havoladan oladi ----------
// Asl fayl GitHub'dagi "reels" shoxida bo'laklab turadi, bu yerda bitta fayl qilib uzatiladi
const RAW = "https://raw.githubusercontent.com/cubimade/bugun-ads/reels/";
const REELS: Record<string, number[]> = existsSync(join(import.meta.dir, "reels.json")) ? JSON.parse(readFileSync(join(import.meta.dir, "reels.json"), "utf8")) : {};
function reel(req: Request, name: string): Response {
  const parts = REELS[name];
  if (!parts) return new Response("topilmadi", { status: 404 });
  const total = parts.reduce((a, b) => a + b, 0);
  let s = 0, e = total - 1, status = 200;
  const h: Record<string, string> = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
  const m = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    s = m[1] ? +m[1] : Math.max(0, total - +m[2]!);
    e = m[1] && m[2] ? Math.min(+m[2], total - 1) : total - 1;
    if (s > e) return new Response(null, { status: 416, headers: { ...h, "Content-Range": `bytes */${total}` } });
    status = 206; h["Content-Range"] = `bytes ${s}-${e}/${total}`;
  }
  h["Content-Length"] = String(e - s + 1);
  if (req.method === "HEAD") return new Response(null, { status, headers: h });
  async function* oqim() {
    let off = 0;
    for (let i = 0; i < parts!.length; i++) {
      const a = off, z = off + parts![i]! - 1; off = z + 1;
      if (z < s || a > e) continue;
      const from = Math.max(s, a) - a, to = Math.min(e, z) - a;
      const r = await fetch(`${Bun.env.REELS_RAW || RAW}${name}.mp4.${i}`, { headers: { Range: `bytes=${from}-${to}` } });
      if (r.status !== 206 && !(r.status === 200 && from === 0 && to === z - a)) throw new Error("bo'lak olinmadi " + r.status);
      for await (const c of r.body!) yield c;
    }
  }
  return new Response(oqim() as any, { status, headers: h });
}

// ---------- arizalar ----------
type Lead = { id: string; vaqt: string; d: Record<string, string> };
const queue: { lead: Lead; n: number }[] = [];
const known = new Set<string>();
const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").split("\n").filter(Boolean) : []);
{
  const sent = new Set(read(SENT));
  for (const line of read(LOG)) {
    try { const l: Lead = JSON.parse(line); known.add(l.id); if (!sent.has(l.id)) queue.push({ lead: l, n: 0 }); } catch {}
  }
  if (queue.length) console.log("qayta ishga tushdi, yuborilmagan ariza:", queue.length);
}

async function forward(l: Lead): Promise<"ok" | "keyin" | "rad"> {
  if (!LEAD_URL) return "keyin";
  try {
    const r = await fetch(LEAD_URL, { method: "POST", body: new URLSearchParams(l.d), signal: AbortSignal.timeout(20000) });
    if (r.ok) return "ok";
    return r.status === 400 ? "rad" : "keyin";
  } catch { return "keyin"; }
}
async function push(item: { lead: Lead; n: number }) {
  const r = await forward(item.lead);
  if (r === "ok") { appendFileSync(SENT, item.lead.id + "\n"); console.log("ariza botga yetdi", item.lead.id, item.n ? `(${item.n + 1}-urinish)` : ""); return; }
  if (r === "rad") { appendFileSync(SENT, item.lead.id + "\n"); console.error("bot serveri arizani rad etdi, diskda qoldi", item.lead.id); return; }
  const wait = RETRY[Math.min(item.n, RETRY.length - 1)]!;
  item.n++;
  console.error("ariza hali yetmadi", item.lead.id, "keyingi urinish", wait / 1000, "soniyadan keyin");
  setTimeout(() => push(item), wait);
}
for (const q of queue) push(q);

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const a = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  a.push(now); hits.set(ip, a);
  return a.length > 10;
}

async function lead(req: Request): Promise<Response> {
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  if (limited(ip)) return new Response("too many", { status: 429 });
  const text = await req.text();
  if (text.length > 10_000) return new Response("too large", { status: 413 });
  const d: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(text)) if (/^[a-z_-]{1,20}$/.test(k)) d[k] = v.slice(0, 300);
  if (d.website) return new Response("ok");
  if (!d.ism || (d.aloqa || "").replace(/\D/g, "").length < 9) return new Response("bad request", { status: 400 });
  delete d["form-name"];
  const id = (/^[a-z0-9-]{8,40}$/.test(d.cid || "") && d.cid) || crypto.randomUUID();
  delete d.cid;
  if (known.has(id)) return new Response("ok");
  const l: Lead = { id, vaqt: new Date().toISOString(), d };
  try { appendFileSync(LOG, JSON.stringify(l) + "\n"); }
  catch (e) {
    // disk ishlamasa, to'g'ridan botga yuboramiz; u ham bo'lmasa, sahifa boshqa yo'l bilan uradi
    console.error("diskka yozilmadi:", String(e));
    return (await forward(l)) === "ok" ? new Response("ok") : new Response("error", { status: 500 });
  }
  known.add(id);
  push({ lead: l, n: 0 });
  return new Response("ok");
}

Bun.serve({
  port: Number(Bun.env.PORT) || 3000,
  hostname: "0.0.0.0",
  async fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === "/health") return Response.json({ ok: existsSync(DATA), sahifa: assets.size });
    if (req.method === "POST" && (pathname === "/ariza" || pathname === "/")) return lead(req);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    const rm = pathname.match(/^\/r\/([a-z0-9-]+)\.mp4$/);
    if (rm) return reel(req, rm[1]!);
    let p = pathname; try { p = decodeURIComponent(pathname); } catch {}
    return serve(req, p);
  },
});
console.log("bugun-sayt ishga tushdi, fayllar:", assets.size);
