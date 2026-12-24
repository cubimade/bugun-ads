// BUGUN MEDIA sayti: sahifalarni beradi, arizani avval diskka yozadi, keyin botga yuboradi.
// Bot serveri javob bermasa, ariza yo'qolmaydi: yetib borguncha qayta uriladi.
// Env: LEAD_URL (bot serveri manzili), DATA_DIR (doimiy disk), PORT
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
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

const RAW = "https://raw.githubusercontent.com/cubimade/bugun-ads/reels/";
// Takrorlanmas kadrlar bitta omborda (o.00, o.01...), har video uchun r.bin'da qaysi bo'lak qayerdaligi yozilgan.
const MANBA = Bun.env.REELS_RAW || RAW, QISM = 95_000_000, OMBOR = join(tmpdir(), "reels_ombor.bin");
type Indeks = { top: number; qism: number; bin: number; rec: Record<string, [number, number, number]> };
let idx: Indeks | null = null, bin = new Uint32Array(0), ish: Promise<void> | null = null;
const holat = { qism: 0, jami: 0, tayyor: false, berildi: 0, xato: "" };
async function ol(nom: string, kerak?: number): Promise<Uint8Array> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(MANBA + nom, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(nom + " " + r.status);
      const b = new Uint8Array(await r.arrayBuffer());
      if (kerak !== undefined && b.length !== kerak) throw new Error(`${nom} hajmi ${b.length}`);
      return b;
    } catch (e) { if (i >= 4) throw e; await Bun.sleep(2000 * (i + 1)); }
  }
}
function ombor(): Promise<void> {
  return (ish ??= (async () => {
    const j: Indeks = JSON.parse(new TextDecoder().decode(await ol("r.json")));
    const b = await ol("r.bin", j.bin);
    bin = new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    holat.jami = j.qism; holat.qism = 0;
    const f = await open(OMBOR, "w+");
    for (let i = 0; i < j.qism; i++) {
      const p = await ol("o." + String(i).padStart(2, "0"), Math.min(QISM, j.top - i * QISM));
      await f.write(p, 0, p.length, i * QISM); holat.qism = i + 1;
    }
    fh = f; idx = j; holat.tayyor = true; holat.xato = "";
    console.log("reels ombori tayyor", j.top);
  })().catch((e) => { ish = null; holat.xato = String(e); console.error("reels ombori", e); throw e; }));
}
let fh: Awaited<ReturnType<typeof open>> | null = null;
async function reel(req: Request, name: string): Promise<Response> {
  if (name === "holat") { ombor().catch(() => {}); return Response.json(holat, { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } }); }
  try { await ombor(); } catch { return new Response("keyinroq", { status: 503 }); }
  const r = idx!.rec[name];
  if (!r) return new Response("topilmadi", { status: 404 });
  const [bosh, soni, total] = r;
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
    const HAJM = 1 << 20; let buf = Buffer.allocUnsafe(HAJM), n = 0, off = 0;
    for (let i = bosh; i < bosh + soni; i++) {
      let a = bin[i * 2]!, l = bin[i * 2 + 1]!; const z = off + l - 1, o = off; off = z + 1;
      if (z < s) continue; if (o > e) break;
      if (z > e) l -= z - e;
      if (o < s) { a += s - o; l -= s - o; }
      while (l > 0) {
        const k = Math.min(l, HAJM - n), { bytesRead } = await fh!.read(buf, n, k, a);
        if (bytesRead !== k) throw new Error("ombordan o'qilmadi");
        n += k; a += k; l -= k;
        if (n === HAJM) { yield buf; buf = Buffer.allocUnsafe(HAJM); n = 0; }
      }
    }
    if (n) yield buf.subarray(0, n);
    holat.berildi++;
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

async function forward(l: Lead, eski = false): Promise<"ok" | "keyin" | "rad"> {
  if (!LEAD_URL) return "keyin";
  try {
    const r = await fetch(LEAD_URL, { method: "POST", body: new URLSearchParams({ ...l.d, cid: l.id, vaqt: l.vaqt, ...(eski ? { eski: "1" } : {}) }), signal: AbortSignal.timeout(20000) });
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

// Bot lidlarni saqlaydigan bo'ldi: oldin yuborilganlari bir marta ro'yxatga kiritiladi
const KOCHDI = join(DATA, "botga_kochirildi");
if (LEAD_URL && !existsSync(KOCHDI)) (async () => {
  await Bun.sleep(Number(Bun.env.KOCHIR_MS || 20000));
  const yolda = new Set(queue.map((q) => q.lead.id));
  for (const line of read(LOG)) {
    let l: Lead; try { l = JSON.parse(line); } catch { continue; }
    if (yolda.has(l.id) || /^\s*(test|sinov)/i.test(l.d.ism || "")) continue;
    for (let i = 0; i < 8; i++) { const r = await forward(l, true); if (r !== "keyin") { console.log("oldingi ariza ko'chirildi", l.id, r); break; } await Bun.sleep(10000); }
    await Bun.sleep(1500);
  }
  appendFileSync(KOCHDI, new Date().toISOString() + "\n");
})();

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
    const rm = pathname.match(/^\/r\/([a-z0-9-]+?)(?:\.mp4)?$/);
    if (rm) return reel(req, rm[1]!);
    let p = pathname; try { p = decodeURIComponent(pathname); } catch {}
    return serve(req, p);
  },
});
console.log("bugun-sayt ishga tushdi, fayllar:", assets.size);
