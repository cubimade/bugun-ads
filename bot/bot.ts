// BUGUN MEDIA — saytdan ariza qabul qiladi, Telegram botga yuboradi, holat va viloyat bo'yicha yuritadi
// Env: TELEGRAM_TOKEN (bot tokeni), TELEGRAM_CHAT_ID (qabul qiluvchi chat). Doimiy disk: /data
// Bot xabarlari (webhook) Bugun Bot tizimiga boradi, unga tegilmaydi: tugmalar Telegram ichidagi oyna (/app) orqali ishlaydi
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN = Bun.env.TELEGRAM_TOKEN || "", CHAT = Bun.env.TELEGRAM_CHAT_ID || "";
const API = Bun.env.TG_API || "https://api.telegram.org";
const DATA = Bun.env.DATA_DIR || "/data", FAYL = DATA + "/lidlar.json";
const DOMEN = Bun.env.RAILWAY_PUBLIC_DOMAIN || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

// ---------- holatlar va viloyatlar ----------
const HOLAT: Record<string, string> = {
  y: "🔴 Gaplashilmadi", k: "📵 Ko'tarmadi", q: "🔁 Qayta qo'ng'iroq", g: "🟢 Gaplashildi",
  u: "📅 Uchrashuv", s: "💰 Shartnoma", x: "❌ Mos emas",
};
const VIL: Record<string, string> = { s: "Surxondaryo", q: "Qashqadaryo", b: "Boshqa viloyat", n: "Viloyati noma'lum" };

type D = Record<string, string>;
type Lid = { id: number; cid: string[]; tel: string; vaqt: string; oxirgi: string; soni: number; d: D; vil: string; joy: string; h: string; hv: string; m?: number; test?: boolean };
let baza: { n: number; lid: Lid[] } = { n: 0, lid: [] };
mkdirSync(DATA, { recursive: true });
if (existsSync(FAYL)) baza = JSON.parse(readFileSync(FAYL, "utf8"));
const saqla = () => { writeFileSync(FAYL + ".yangi", JSON.stringify(baza)); renameSync(FAYL + ".yangi", FAYL); };

const TUMAN: [string, RegExp][] = [
  ["s", /surxon|termiz|denov|sherobod|qumqo|boysun|sariosiyo|uzun\b|sho.?rchi|jarqo|angor|muzrabot|oltinsoy|qiziriq|bandixon/i],
  ["q", /qashqa|qarshi|shahrisabz|kitob|g.?uzor|koson|kasbi|muborak|nishon|chiroqchi|yakkabog|qamashi|dehqonobod|mirishkor/i],
  ["b", /boshqa viloyat|toshkent|samarqand|buxoro|navoiy|jizzax|sirdaryo|farg|andijon|namangan|xorazm|nukus|qoraqalp/i],
];
function joylash(d: D): [string, string] {
  if (d.sahifa === "surxondaryo" || /^SURXONDARYO:/.test(d.holat || "")) {
    const j = (d.holat || "").split(" | ")[0]!.replace(/^SURXONDARYO:\s*/, "").trim();
    if (!j) return ["s", ""];
    if (/^Qashqadaryo$/i.test(j)) return ["q", ""];
    if (/boshqa viloyat/i.test(j)) return ["b", /yoki/.test(j) ? j : ""];
    return ["s", j];
  }
  for (const v of [d.hudud, d.shahar]) for (const [k, re] of TUMAN) if (v && re.test(v)) return [k, v];
  return ["n", ""];
}

// ---------- matn ----------
const esc = (s: unknown) => String(s ?? "").slice(0, 300).replace(/[<&>]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
const OY = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const vaqt = (iso: string) => { const t = new Date(new Date(iso).getTime() + 5 * 3600e3); return `${t.getUTCDate()}-${OY[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)}`; };
const raqam = (l: Lid) => (l.tel ? "+" + l.tel : esc(l.d.aloqa));
const joyMatn = (l: Lid) => VIL[l.vil] + (l.joy ? ", " + esc(l.joy) : "");
const TOIFA: Record<string, string> = { A: "🔥 A, issiq: 10 daqiqada qo'ng'iroq", B: "🌤 B, iliq: shu kuni qo'ng'iroq", C: "❄️ C, sovuq: vaqt bo'lsa" };

function karta(l: Lid, bosh = "👤 <b>Lid</b>"): string {
  const d = l.d, q: string[] = [bosh, ""];
  const qo = (nom: string, v?: string) => { if (v) q.push(`${nom} ${esc(v)}`); };
  q.push(`👤 <b>${esc(d.ism)}</b>`, `📞 ${raqam(l)}`, `📍 <b>${joyMatn(l)}</b>`);
  qo("🏷 Soha:", d.kim); qo("🎯 Yo'nalish:", d.yonalish); qo("💰 Byudjet:", d.byudjet); qo("⏱ Boshlash:", d.muddat); qo("📸 Instagram:", d.instagram);
  if (TOIFA[d.toifa || ""]) q.push(TOIFA[d.toifa!]!);
  if (d.sahifa !== "surxondaryo" && !/^SURXONDARYO:/.test(d.holat || "")) qo("📊 Hozir:", d.holat);
  qo("🎬 Video:", d.video); if (d.manba && d.manba !== "noma'lum") qo("🎞 Reels:", d.manba);
  q.push(`🕐 ${vaqt(l.oxirgi)}${l.soni > 1 ? ` (${l.soni}-marta yubordi, birinchisi ${vaqt(l.vaqt)})` : ""}`);
  q.push("", `<b>Holat: ${HOLAT[l.h]}</b>${l.hv ? ` · ${vaqt(l.hv)}` : ""}`);
  return q.join("\n");
}
type Tugma = { text: string; url?: string; web_app?: { url: string } };
const oyna = (q = "") => ({ web_app: { url: `https://${DOMEN}/app${q}` } });
function tugmalar(l: Lid): Tugma[][] {
  if (!DOMEN) return [];
  const t = (k: string): Tugma => ({ text: (l.h === k ? "✓ " : "") + HOLAT[k], ...oyna(`?h=${l.id}:${k}`) });
  const o: Tugma[] = [];
  if (l.tel.length === 12) o.push({ text: "✈️ Telegramda yozish", url: `https://t.me/+${l.tel}` });
  if (!l.test) o.push(l.vil === "n" ? { text: "📍 Viloyatni belgilash", ...oyna(`?id=${l.id}`) } : { text: "📋 Hamma lidlar", ...oyna() });
  return [[t("y"), t("k")], [t("q"), t("g")], [t("u"), t("s")], [t("x")], o];
}

// ---------- Telegram ----------
async function tg(usul: string, body: unknown): Promise<any> {
  try {
    const r = await fetch(`${API}/bot${TOKEN}/${usul}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const j: any = await r.json();
    if (!j.ok && !/not modified/.test(j.description || "")) console.error("Telegram xato:", usul, j.error_code, j.description);
    return j;
  } catch (e) { console.error("Telegram javob bermadi:", usul, (e as Error).name); return { ok: false }; }
}
const yoz = (matn: string, tug: Tugma[][], jim = false) => tg("sendMessage", { chat_id: CHAT, text: matn, parse_mode: "HTML", link_preview_options: { is_disabled: true }, disable_notification: jim, reply_markup: { inline_keyboard: tug } });
const almashtir = (m: number, matn: string, tug: Tugma[][]) => tg("editMessageText", { chat_id: CHAT, message_id: m, text: matn, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: tug } });

// ---------- Telegram ichidagi oyna ----------
function kim(init: unknown): boolean {
  const p = new URLSearchParams(String(init || "")), hash = p.get("hash") || ""; p.delete("hash");
  if (!TOKEN || !/^[0-9a-f]{64}$/.test(hash)) return false;
  const matn = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const h = createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(matn).digest();
  if (!timingSafeEqual(h, Buffer.from(hash, "hex"))) return false;
  if (Math.abs(Date.now() / 1000 - Number(p.get("auth_date"))) > 2 * 86400) return false;
  try { return String(JSON.parse(p.get("user") || "{}").id) === CHAT; } catch { return false; }
}
const korinish = (l: Lid) => ({
  id: l.id, ism: l.d.ism, kim: l.d.kim || "", tel: l.tel, vil: l.vil, joy: l.joy, h: l.h, vaqt: vaqt(l.oxirgi),
  q: [["Telefon", raqam(l)], ["Soha", l.d.kim], ["Yo'nalish", l.d.yonalish], ["Byudjet", l.d.byudjet], ["Boshlash", l.d.muddat], ["Daraja", (TOIFA[l.d.toifa || ""] || "").replace(/^\S+ /, "")],
    ["Instagram", l.d.instagram], ["Video", l.d.video], ["Reels", l.d.manba], ["Ariza", vaqt(l.oxirgi) + (l.soni > 1 ? `, ${l.soni} marta yuborgan` : "")], ["Holat", HOLAT[l.h] + (l.hv ? ", " + vaqt(l.hv) : "")]].filter((x) => x[1]),
});
async function api(b: any): Promise<Response> {
  if (!kim(b?.init)) return new Response("no", { status: 403 });
  let test: unknown;
  if (b.amal === "holat" || b.amal === "viloyat") {
    const l = baza.lid.find((q) => q.id === Number(b.id));
    if (!l) return new Response("topilmadi", { status: 404 });
    if (b.amal === "holat" && Object.hasOwn(HOLAT, b.h) && l.h !== b.h) { l.h = b.h; l.hv = new Date().toISOString(); saqla(); console.log("holat:", l.d.ism, HOLAT[l.h], l.d.manba || ""); }
    if (b.amal === "viloyat" && Object.hasOwn(VIL, b.v)) { l.vil = b.v; saqla(); }
    if (l.m) await almashtir(l.m, karta(l), tugmalar(l));
    if (l.test) test = korinish(l);
  }
  const lid = haqiqiy().sort((a, c) => (a.oxirgi < c.oxirgi ? 1 : -1)).map(korinish);
  return Response.json({ holat: HOLAT, vil: VIL, lid, test }, { headers: { "Cache-Control": "no-store" } });
}
const haqiqiy = () => baza.lid.filter((l) => !l.test);

// ---------- ariza ----------
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  if (hits.size > 5000) hits.clear();
  arr.push(now); hits.set(ip, arr); return arr.length > 20;
}
async function readBody(req: Request): Promise<D> {
  const text = (await req.text()).slice(0, 20_000);
  let o: Record<string, unknown> = {};
  if ((req.headers.get("content-type") || "").includes("application/json")) { try { o = JSON.parse(text); } catch {} }
  else o = Object.fromEntries(new URLSearchParams(text));
  const d: D = {};
  for (const [k, v] of Object.entries(o || {})) if (/^[a-z_-]{1,20}$/.test(k) && v != null) d[k] = String(v).trim().slice(0, 300);
  return d;
}
const yolda = new Map<string, Promise<boolean>>();
async function qabul(d: D): Promise<boolean> {
  const cid = d.cid || "", eski = d.eski === "1", v = d.vaqt && !isNaN(Date.parse(d.vaqt)) ? new Date(d.vaqt).toISOString() : new Date().toISOString();
  delete d.cid; delete d.eski; delete d.vaqt; delete d["form-name"];
  if (cid && baza.lid.some((l) => l.cid.includes(cid))) return true; // takror so'rov, xabar allaqachon yetgan
  let son = d.aloqa!.replace(/\D/g, ""); if (son.length === 9) son = "998" + son;
  const test = /^\s*(test|sinov)/i.test(d.ism!), [vil, joy] = joylash(d);
  const bor = baza.lid.find((l) => l.tel === son && !!l.test === test);
  // oldingi versiya cid'siz saqlagan ariza ko'chirilganda ikkinchi marta sanalmaydi
  const oshaOzi = !!bor && eski && !bor.cid.length && Math.abs(Date.parse(bor.vaqt) - Date.parse(v)) < 120_000;
  const l: Lid = bor
    ? { ...bor, cid: [...bor.cid, cid].filter(Boolean), soni: bor.soni + (oshaOzi ? 0 : 1), vaqt: v < bor.vaqt ? v : bor.vaqt, oxirgi: v > bor.oxirgi ? v : bor.oxirgi, d: v >= bor.oxirgi ? { ...bor.d, ...Object.fromEntries(Object.entries(d).filter(([, q]) => q)) } : bor.d, vil: vil === "n" ? bor.vil : vil, joy: joy || bor.joy }
    : { id: ++baza.n, cid: cid ? [cid] : [], tel: son, vaqt: v, oxirgi: v, soni: 1, d, vil, joy, h: "y", hv: "", ...(test ? { test: true } : {}) };
  const bosh = test ? "🧪 <b>Sinov arizasi</b> (ro'yxatga kirmaydi)" : eski ? "📥 <b>Oldingi ariza</b>" : bor ? "♻️ <b>Yana ariza yubordi</b>" : "🔥 <b>Yangi ariza</b>";
  let r = await yoz(karta(l, bosh), tugmalar(l), eski);
  if (!r.ok && r.error_code === 400) r = await yoz(karta(l, bosh), [], eski); // tugma sababli rad etilsa, ariza baribir yetib boradi
  if (!r.ok) return false;
  l.m = r.result.message_id;
  // javob kutilayotganda holat o'zgargan bo'lishi mumkin: bazadagi yozuvni ustidan yangilaymiz
  const i = baza.lid.findIndex((q) => q.id === l.id);
  if (i >= 0) baza.lid[i] = { ...l, h: baza.lid[i]!.h, hv: baza.lid[i]!.hv }; else baza.lid.push(l);
  saqla(); return true;
}

const OYNA = String.raw`<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Lidlar</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
:root{--f:var(--tg-theme-bg-color,#fff);--f2:var(--tg-theme-secondary-bg-color,#f1f1f4);--m:var(--tg-theme-text-color,#000);--k:var(--tg-theme-hint-color,#707579);--a:var(--tg-theme-button-color,#2481cc);--am:var(--tg-theme-button-text-color,#fff)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--f2);color:var(--m);font:16px/1.4 system-ui,-apple-system,Roboto,sans-serif;padding-bottom:calc(24px + env(safe-area-inset-bottom))}
button,a{font:inherit;color:inherit}
.bosh{position:sticky;top:0;background:var(--f2);padding:12px 0 8px;z-index:2}
.qat{display:flex;gap:8px;overflow-x:auto;padding:0 12px;scrollbar-width:none}.qat::-webkit-scrollbar{display:none}.qat+.qat{margin-top:8px}
.qat button{flex:none;border:0;border-radius:18px;background:var(--f);min-height:40px;padding:0 14px;white-space:nowrap}
.qat button[aria-pressed=true]{background:var(--a);color:var(--am)}
.lid{background:var(--f);border-radius:14px;margin:8px 12px;overflow:hidden}
.ust{display:block;width:100%;text-align:left;border:0;background:none;padding:12px 14px}
.ust b{font-size:17px}.ust span{display:block;color:var(--k);font-size:14px}.ust .h{float:right;color:var(--m);margin-left:8px}
.ich{padding:0 14px 14px}.ich dl{margin:0 0 12px;display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:15px}.ich dt{color:var(--k)}.ich dd{margin:0;overflow-wrap:anywhere}
.tug{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.tug.uch{grid-template-columns:1fr 1fr 1fr}
.tug button,.tug a{display:flex;align-items:center;justify-content:center;text-align:center;border:0;border-radius:10px;background:var(--f2);min-height:44px;padding:6px 8px;text-decoration:none;font-size:15px}
.tug [aria-pressed=true],.tug .asos{background:var(--a);color:var(--am)}
.yoz{color:var(--k);font-size:14px;margin:14px 0 0}.xabar{padding:48px 24px;text-align:center;color:var(--k)}
.tez{position:fixed;inset:0;display:grid;place-items:center;background:var(--f);font-size:22px;text-align:center;padding:24px}
</style></head><body><div id="ildiz"><p class="xabar">Yuklanmoqda</p></div>
<script>
const T=window.Telegram&&Telegram.WebApp,I=document.getElementById('ildiz');let B=null,vil='*',hol='*',ochiq=0,band=false;
const e=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function sora(o){const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({init:T?T.initData:''},o))});if(!r.ok)throw r.status;return r.json()}
const xato=k=>k===403?"Bu oyna faqat botning ichidan ochiladi. Botdagi «Hamma lidlar» tugmasini bosing.":"Internet uzildi. Qayta ochib ko'ring.";
const em=h=>B.holat[h].split(' ')[0];
function chiz(){const V=B.lid.filter(l=>vil==='*'||l.vil===vil),L=V.filter(l=>hol==='*'||l.h===hol);let s='<div class="bosh"><div class="qat">';
 const n=v=>B.lid.filter(l=>l.vil===v).length;s+=tab('v','*','Hammasi '+B.lid.length,vil);for(const v in B.vil)if(n(v)||v==='s'||v==='q')s+=tab('v',v,B.vil[v]+' '+n(v),vil);
 s+='</div><div class="qat">'+tab('f','*','Har qanday holat',hol);for(const h in B.holat){const k=V.filter(l=>l.h===h).length;if(k||h===hol)s+=tab('f',h,B.holat[h]+' '+k,hol)}s+='</div></div>';
 if(!L.length)s+='<p class="xabar">Bu bo\'limda lid yo\'q</p>';
 for(const l of L){s+='<section class="lid"><button class="ust" data-o="'+l.id+'" aria-expanded="'+(ochiq===l.id)+'"><span class="h">'+e(B.holat[l.h])+'</span><b>'+e(l.ism)+'</b><span>'+e([l.kim,l.joy||B.vil[l.vil],l.vaqt].filter(Boolean).join(', '))+'</span></button>';
  if(ochiq===l.id){s+='<div class="ich"><dl>';for(const q of l.q)s+='<dt>'+e(q[0])+'</dt><dd>'+e(q[1])+'</dd>';s+='</dl><div class="tug"><a class="asos" href="tel:+'+l.tel+'">Qo\'ng\'iroq</a><button data-t="'+l.tel+'">Telegramda yozish</button></div><p class="yoz">Holat</p><div class="tug">';
   for(const h in B.holat)s+='<button data-h="'+h+'" data-id="'+l.id+'" aria-pressed="'+(l.h===h)+'">'+e(B.holat[h])+'</button>';s+='</div><p class="yoz">Viloyat</p><div class="tug uch">';
   for(const v of ['s','q','b'])s+='<button data-l="'+v+'" data-id="'+l.id+'" aria-pressed="'+(l.vil===v)+'">'+e(B.vil[v])+'</button>';s+='</div></div>'}
  s+='</section>'}
 const x=[...document.querySelectorAll('.qat')].map(q=>q.scrollLeft);I.innerHTML=s;document.querySelectorAll('.qat').forEach((q,i)=>q.scrollLeft=x[i]||0)}
const tab=(k,v,m,t)=>'<button data-'+k+'="'+v+'" aria-pressed="'+(t===v)+'">'+e(m)+'</button>';
I.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b||!B)return;const d=b.dataset;
 if(d.v){vil=d.v;hol='*';ochiq=0;return chiz()}if(d.f){hol=d.f;ochiq=0;return chiz()}if(d.o){ochiq=ochiq===+d.o?0:+d.o;return chiz()}
 if(d.t){const u='https://t.me/+'+d.t;return T&&T.openTelegramLink?T.openTelegramLink(u):open(u)}
 if((d.h||d.l)&&!band){band=true;try{B=await sora(d.h?{amal:'holat',id:+d.id,h:d.h}:{amal:'viloyat',id:+d.id,v:d.l});if(T&&T.HapticFeedback)T.HapticFeedback.notificationOccurred('success');chiz()}catch(k){if(T&&T.showAlert)T.showAlert(xato(k))}band=false}});
(async()=>{if(T){T.ready();T.expand()}const p=new URLSearchParams(location.search),h=(p.get('h')||'').split(':');
 try{if(h.length===2){B=await sora({amal:'holat',id:+h[0],h:h[1]});const l=B.lid.find(q=>q.id===+h[0])||B.test;I.innerHTML='<div class="tez"><div><b>'+e(l?l.ism:'')+'</b><br>'+e(B.holat[h[1]]||'')+'</div></div>';if(T&&T.HapticFeedback)T.HapticFeedback.notificationOccurred('success');setTimeout(()=>{if(T)T.close()},650);return}
  B=await sora({amal:'royxat'});const id=+(p.get('id')||0);if(id)ochiq=id;chiz()}catch(k){I.innerHTML='<p class="xabar">'+xato(k)+'</p>'}})();
</script></body></html>`;

Bun.serve({
  port: Number(Bun.env.PORT) || 3000,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method === "GET" && url.pathname === "/app") return new Response(OYNA, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" } });
    if (req.method === "GET") return new Response("bugun-leads ok", { headers: CORS });
    if (req.method === "POST" && url.pathname === "/api") return api(await req.json().catch(() => null));
    if (req.method !== "POST" || url.pathname !== "/lead") return new Response("not found", { status: 404, headers: CORS });
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (limited(ip)) return new Response("too many", { status: 429, headers: CORS });
    const d = await readBody(req);
    if (d.website) return new Response("ok", { headers: CORS }); // honeypot
    if (!d.ism || (d.aloqa || "").replace(/\D/g, "").length < 9) return new Response("bad request", { status: 400, headers: CORS });
    if (!TOKEN || !CHAT) { console.error("TELEGRAM_TOKEN yoki TELEGRAM_CHAT_ID o'rnatilmagan"); return new Response("saved", { status: 502, headers: CORS }); }
    const kalit = d.cid || "", log = ["ariza:", d.ism, d.aloqa, d.kim, d.byudjet, d.manba || ""];
    let ish = kalit ? yolda.get(kalit) : undefined;
    if (!ish) { ish = qabul(d).finally(() => yolda.delete(kalit)); if (kalit) yolda.set(kalit, ish); }
    const ok = await ish.catch((e) => { console.error("ariza xatosi:", String(e)); return false; });
    console.log(...log, ok ? "→ telegram ok" : "→ telegram FAIL");
    return new Response(ok ? "ok" : "saved", { status: ok ? 200 : 502, headers: CORS });
  },
});
console.log("bugun-leads ishga tushdi, lidlar:", baza.lid.length, existsSync(FAYL) ? "" : "(baza hali bo'sh)");

