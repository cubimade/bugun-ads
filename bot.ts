// BUGUN MEDIA — saytdan ariza qabul qiladi, Telegram botga yuboradi, holat va viloyat bo'yicha yuritadi
// Env: TELEGRAM_TOKEN (bot tokeni), TELEGRAM_CHAT_ID (qabul qiluvchi chat). Doimiy disk: /data
// Bot xabarlari (webhook) Bugun Bot tizimiga boradi, unga tegilmaydi: tugmalar Telegram ichidagi oyna (/app) orqali ishlaydi
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync } from "node:zlib";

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
const SABAB: Record<string, string> = { b: "Byudjeti kam", y: "Biznesi yo'q", q: "Qiziqmadi", v: "Hozir vaqti emas", a: "Boshqa bilan ishlayapti", r: "Raqam xato" };
const MUAMMO: Record<string, string> = { n: "Narx qimmat", o: "O'ylab ko'radi", m: "Kimdir bilan maslahatlashadi", i: "Ishonchi yo'q", v: "Hozir vaqti emas", t: "Tushunmadi, qayta tushuntirish kerak", y: "Muammo yo'q" };
const VIL: Record<string, string> = { s: "Surxondaryo", q: "Qashqadaryo", b: "Boshqa viloyat", n: "Viloyati noma'lum" };

type D = Record<string, string>;
type Lid = { id: number; cid: string[]; tel: string; vaqt: string; oxirgi: string; soni: number; d: D; vil: string; joy: string; h: string; hv: string; m?: number; test?: boolean; tar?: [string, string][]; sabab?: string; summa?: number; izoh?: string; mu?: string };
let baza: { n: number; lid: Lid[]; kl?: number; qb?: string[]; mt?: string } = { n: 0, lid: [] };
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
const muMatn = (l: Lid) => [...(l.mu || "")].map((k) => MUAMMO[k]).filter(Boolean).join(", ");
const TOIFA: Record<string, string> = { A: "🔥 A, issiq: 10 daqiqada qo'ng'iroq", B: "🌤 B, iliq: shu kuni qo'ng'iroq", C: "❄️ C, sovuq: vaqt bo'lsa" };

function karta(l: Lid, bosh = "👤 <b>Lid</b>"): string {
  const d = l.d, q: string[] = [bosh, ""];
  const qo = (nom: string, v?: string) => { if (v) q.push(`${nom} ${esc(v)}`); };
  q.push(`👤 <b>${esc(d.ism)}</b>`, `📞 ${raqam(l)}`, `📍 <b>${joyMatn(l)}</b>`);
  qo("🏷 Soha:", d.kim); qo("🎯 Yo'nalish:", d.yonalish); qo("💰 Byudjet:", d.byudjet); qo("⏱ Boshlash:", d.muddat); qo("📸 Instagram:", d.instagram);
  if (TOIFA[d.toifa || ""]) q.push(TOIFA[d.toifa!]!);
  if (d.sahifa !== "surxondaryo" && !/^SURXONDARYO:/.test(d.holat || "")) qo("📊 Hozir:", d.holat);
  qo("🎬 Video:", d.video); if (d.manba && d.manba !== "noma'lum") qo(d.qol ? "📲 Qayerdan:" : "🎞 Reels:", d.manba);
  q.push(`🕐 ${vaqt(l.oxirgi)}${l.soni > 1 ? ` (${l.soni}-marta yubordi, birinchisi ${vaqt(l.vaqt)})` : ""}`);
  q.push("", `<b>Holat: ${HOLAT[l.h]}</b>${l.hv ? ` · ${vaqt(l.hv)}` : ""}`);
  if (l.h === "x" && l.sabab) q.push(`Sababi: ${SABAB[l.sabab]}`);
  if (l.h === "s" && l.summa) q.push(`Shartnoma: oyiga $${l.summa}`);
  if (l.mu && l.h !== "x") q.push(`${l.mu === "y" ? "👍" : "⚠️"} ${muMatn(l)}`);
  if (l.izoh) q.push(`📝 ${esc(l.izoh)}`);
  return q.join("\n");
}
type Tugma = { text: string; url?: string; web_app?: { url: string } };
const oyna = (q = "") => ({ web_app: { url: `https://${DOMEN}/app${q}` } });
function tugmalar(l: Lid): Tugma[][] {
  if (!DOMEN) return [];
  const t = (k: string): Tugma => ({ text: (l.h === k ? "✓ " : "") + HOLAT[k], ...oyna(`?h=${l.id}:${k}`) });
  const o: Tugma[] = [];
  if (l.tel.length === 12) o.push({ text: "✈️ Yozish", url: `https://t.me/+${l.tel}` });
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
const imzo = (m: string) => createHmac("sha256", TOKEN).update(`klaviatura:${CHAT}:${m}`).digest("hex").slice(0, 48);
const kalitYasa = (kun: number) => { const m = Math.floor(Date.now() / 1000 + kun * 86400).toString(36); return `${m}.${imzo(m)}`; };
function kalitTogri(k: unknown): boolean {
  const [m, h] = String(k || "").split("."), t = imzo(m || "");
  return !!TOKEN && !!CHAT && !!h && h.length === t.length && timingSafeEqual(Buffer.from(h), Buffer.from(t)) && parseInt(m!, 36) > Date.now() / 1000;
}
const KLAV_KUN = 120;
async function klaviatura(matn: string): Promise<boolean> {
  if (!DOMEN) return false;
  const k = kalitYasa(KLAV_KUN), t = (text: string, q: string) => ({ text, web_app: { url: `https://${DOMEN}/app?k=${k}&${q}` } });
  const r = await tg("sendMessage", { chat_id: CHAT, text: matn, disable_notification: true, reply_markup: { is_persistent: true, resize_keyboard: true, keyboard: [
    [t("📊 Bugun", "d=0"), t("📅 Kecha", "d=1"), t("🗓 7 kun", "d=7")],
    [t("🔴 Gaplashilmaganlar", "f=y"), t("📋 Hammasi", "b=l")],
    [t("➕ Qo'shish", "b=q"), t("📈 Hisobot", "b=h"), t("📥 Excel", "b=x")],
  ] } });
  if (r.ok) { baza.kl = Date.now(); saqla(); console.log("pastki tugmalar yangilandi"); }
  return !!r.ok;
}
// chapdagi ko'k tugma: Bugun Bot buyruqlari (boshqa, bo'sh baza) o'rniga shu lidlarni ochadi. Webhook'ga tegilmaydi
async function kokTugma() {
  const url = `https://${DOMEN}/app`; if (!DOMEN || baza.mt === url) return;
  const r = await tg("setChatMenuButton", { chat_id: CHAT, menu_button: { type: "web_app", text: "Lidlar", web_app: { url } } });
  if (!r.ok) return;
  baza.mt = url; saqla(); console.log("ko'k tugma lidlarga ulandi");
  await klaviatura("Chapdagi ko'k «Lidlar» tugmasi va pastdagi tugmalar endi bitta bazani ochadi.");
}
function kim(init: unknown): boolean {
  const p = new URLSearchParams(String(init || "")), hash = p.get("hash") || ""; p.delete("hash");
  if (!TOKEN || !/^[0-9a-f]{64}$/.test(hash)) return false;
  const matn = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const h = createHmac("sha256", createHmac("sha256", "WebAppData").update(TOKEN).digest()).update(matn).digest();
  if (!timingSafeEqual(h, Buffer.from(hash, "hex"))) return false;
  if (Math.abs(Date.now() / 1000 - Number(p.get("auth_date"))) > 2 * 86400) return false;
  try { return String(JSON.parse(p.get("user") || "{}").id) === CHAT; } catch { return false; }
}
// eng uzoq yetgan bosqichi: 1 gaplashildi, 2 uchrashuv, 3 shartnoma
const BOSQICH: Record<string, number> = { g: 1, u: 2, s: 3 };
const bosqich = (l: Lid) => (l.h === "y" ? 0 : BOSQICH[l.h] || Math.max(0, ...(l.tar || []).map(([h]) => BOSQICH[h] || 0)));
const birinchi = (l: Lid) => { if (l.d.qol) return null; const t = (l.tar || []).find(([h]) => h !== "y"); return t && l.h !== "y" ? Math.max(0, Math.round((Date.parse(t[1]) - Date.parse(l.vaqt)) / 60000)) : null; };
const kunNom = (iso: string | number) => Math.floor((new Date(iso).getTime() / 1000 + 5 * 3600) / 86400);
const korinish = (l: Lid) => ({
  kun: kunNom(Date.now()) - kunNom(l.oxirgi), mu: l.mu || "",
  bos: bosqich(l), bir: birinchi(l), sabab: l.sabab || "", summa: l.summa || 0, izoh: l.izoh || "", manba: l.d.manba && l.d.manba !== "noma'lum" ? l.d.manba : "", byudjet: l.d.byudjet || "",
  id: l.id, ism: l.d.ism, kim: l.d.kim || "", tel: l.tel, vil: l.vil, joy: l.joy, h: l.h, vaqt: vaqt(l.oxirgi),
  q: [["Telefon", raqam(l)], ["Soha", l.d.kim], ["Yo'nalish", l.d.yonalish], ["Byudjet", l.d.byudjet], ["Boshlash", l.d.muddat], ["Daraja", (TOIFA[l.d.toifa || ""] || "").replace(/^\S+ /, "")],
    ["Instagram", l.d.instagram], ["Video", l.d.video], [l.d.qol ? "Qayerdan" : "Reels", l.d.manba], ["Ariza", vaqt(l.oxirgi) + (l.soni > 1 ? `, ${l.soni} marta yuborgan` : "")], ["Holat", HOLAT[l.h] + (l.hv ? ", " + vaqt(l.hv) : "")]].filter((x) => x[1]),
});
const muTartib = (v: unknown) => { const k = Object.keys(MUAMMO).filter((x) => String(v || "").includes(x)); return k.length > 1 ? k.filter((x) => x !== "y").join("") : k.join(""); };
// saytdan emas, telefon yoki tanish orqali kelgan lid
async function qolda(b: any): Promise<number> {
  let tel = String(b.tel || "").replace(/\D/g, ""); if (tel.length === 9) tel = "998" + tel;
  if (tel.length !== 12) return 0;
  const bor = baza.lid.find((l) => l.tel === tel && !l.test); if (bor) return bor.id;
  const hozir = new Date().toISOString(), q = (v: unknown) => String(v || "").trim().slice(0, 300), h = Object.hasOwn(HOLAT, b.h) ? b.h : "g";
  const l: Lid = { id: ++baza.n, cid: [], tel, vaqt: hozir, oxirgi: hozir, soni: 1, d: { ism: q(b.ism) || "Ismi yo'q", aloqa: "+" + tel, kim: q(b.kim), byudjet: q(b.byudjet), manba: q(b.manba) || "Telefon qildi", qol: "1" }, vil: Object.hasOwn(VIL, b.v) ? b.v : "s", joy: "", h, hv: hozir, tar: [...(Object.hasOwn(HOLAT, b.oldin) ? [[b.oldin, hozir] as [string, string]] : []), [h, hozir]], izoh: q(b.izoh), mu: muTartib(b.mu) };
  baza.lid.push(l); saqla(); console.log("qo'lda qo'shildi:", l.d.ism, l.d.kim);
  const r = await yoz(karta(l, "➕ <b>Qo'lda qo'shildi</b>"), tugmalar(l), true);
  if (r.ok) { l.m = r.result.message_id; saqla(); }
  return l.id;
}
function holatQoy(l: Lid, h: string) {
  if (!Object.hasOwn(HOLAT, h) || l.h === h) return;
  const hozir = new Date(); l.tar ||= [];
  if (l.tar.length && hozir.getTime() - Date.parse(l.tar.at(-1)![1]) < 60_000) l.tar.pop(); // adashib bosilgani hisobga kirmaydi
  l.h = h; l.hv = hozir.toISOString(); l.tar.push([l.h, l.hv]); saqla(); console.log("holat:", l.d.ism, HOLAT[l.h], l.d.manba || "");
}
// Chatda aytilgan lidlar: QOLDA o'zgaruvchisidagi JSON ro'yxat. Har yozuvda takrorlanmas `b` kaliti bor, bir marta bajariladi
async function chatdan() {
  let Q: any[] = [];
  try { Q = JSON.parse(Bun.env.QOLDA || "[]"); } catch { console.error("QOLDA o'qilmadi"); }
  for (const b of Q) {
    if (!b?.b || (baza.qb ||= []).includes(b.b)) continue;
    let tel = String(b.tel || "").replace(/\D/g, ""); if (tel.length === 9) tel = "998" + tel;
    const l = baza.lid.find((x) => x.tel === tel && !x.test);
    if (l) {
      for (const k of ["ism", "kim", "byudjet", "muddat"]) if (b[k]) l.d[k] = String(b[k]).slice(0, 300);
      if (Object.hasOwn(VIL, b.v)) l.vil = b.v;
      if (Object.hasOwn(SABAB, b.sabab)) l.sabab = b.sabab;
      if (b.summa) l.summa = Number(b.summa) || 0;
      if (b.mu) l.mu = muTartib(b.mu);
      if (b.izoh) l.izoh = String(b.izoh).trim().slice(0, 300);
      holatQoy(l, b.h || ""); saqla();
      if (l.m) await almashtir(l.m, karta(l), tugmalar(l));
    } else if (!(await qolda(b))) { console.error("chatdan: raqam noto'g'ri", b.b); continue; }
    baza.qb!.push(b.b); saqla(); console.log("chatdan kiritildi:", b.b);
  }
}
async function api(b: any): Promise<Response> {
  if (!kim(b?.init) && !kalitTogri(b?.k)) return new Response("no", { status: 403 });
  let test: unknown, yangi: number | undefined;
  if (b.amal === "yangi" && !(yangi = await qolda(b))) return new Response("raqam", { status: 400 });
  if (b.amal === "excel") { if (!(await excel())) return new Response("excel", { status: 502 }); }
  if (b.amal === "tugmalar") await klaviatura("Pastdagi tugmalar tiklandi.");
  if (["holat", "viloyat", "sabab", "summa", "izoh", "muammo"].includes(b.amal)) {
    const l = baza.lid.find((q) => q.id === Number(b.id));
    if (!l) return new Response("topilmadi", { status: 404 });
    if (b.amal === "holat") holatQoy(l, String(b.h));
    if (b.amal === "viloyat" && Object.hasOwn(VIL, b.v)) { l.vil = b.v; saqla(); }
    if (b.amal === "sabab" && Object.hasOwn(SABAB, b.s)) { l.sabab = b.s; saqla(); console.log("sabab:", l.d.ism, SABAB[l.sabab!], l.d.manba || ""); }
    if (b.amal === "summa") { l.summa = Math.min(1e6, Math.max(0, Math.round(Number(b.n) || 0))); saqla(); console.log("summa:", l.d.ism, l.summa, l.d.manba || ""); }
    if (b.amal === "muammo") { l.mu = muTartib(b.m); saqla(); console.log("muammo:", l.d.ism, muMatn(l) || "-", l.d.manba || ""); }
    if (b.amal === "izoh") { l.izoh = String(b.t || "").trim().slice(0, 300); saqla(); }
    if (l.m) await almashtir(l.m, karta(l), tugmalar(l));
    if (l.test) test = korinish(l);
  }
  const lid = haqiqiy().sort((a, c) => (a.oxirgi < c.oxirgi ? 1 : -1)).map(korinish);
  return Response.json({ holat: HOLAT, vil: VIL, sabablar: SABAB, muammolar: MUAMMO, lid, test, yangi }, { headers: { "Cache-Control": "no-store" } });
}
const haqiqiy = () => baza.lid.filter((l) => !l.test);

// ---------- Excel (kutubxonasiz .xlsx: ZIP ichida XML) ----------
function zip(F: [string, string][]): Buffer {
  const L: Buffer[] = [], C: Buffer[] = []; let o = 0;
  for (const [nom, matn] of F) {
    const n = Buffer.from(nom), x = Buffer.from(matn), z = deflateRawSync(x), c = Bun.hash.crc32(x) >>> 0;
    const a = Buffer.alloc(30); a.writeUInt32LE(0x04034b50, 0); a.writeUInt16LE(20, 4); a.writeUInt16LE(0x0800, 6); a.writeUInt16LE(8, 8); a.writeUInt16LE(0x21, 12); a.writeUInt32LE(c, 14); a.writeUInt32LE(z.length, 18); a.writeUInt32LE(x.length, 22); a.writeUInt16LE(n.length, 26);
    const b = Buffer.alloc(46); b.writeUInt32LE(0x02014b50, 0); b.writeUInt16LE(20, 4); a.copy(b, 6, 4, 30); b.writeUInt32LE(o, 42);
    L.push(a, n, z); C.push(b, n); o += 30 + n.length + z.length;
  }
  const d = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(F.length, 8); e.writeUInt16LE(F.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(o, 16);
  return Buffer.concat([...L, d, e]);
}
function xlsx(Q: string[][], en: number[]): Buffer {
  const X = (v: string) => v.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/[<&>]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!)), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org/";
  const q = Q.map((r, i) => `<row r="${i + 1}">` + r.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"${i ? "" : ' s="1"'}><is><t xml:space="preserve">${X(v)}</t></is></c>`).join("") + "</row>").join("");
  return zip([
    ["[Content_Types].xml", `${H}<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `${H}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${H}<workbook xmlns="${M}spreadsheetml/2006/main" xmlns:r="${M}officeDocument/2006/relationships"><sheets><sheet name="Lidlar" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${H}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${M}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${H}<styleSheet xmlns="${M}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `${H}<worksheet xmlns="${M}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${en.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${q}</sheetData><autoFilter ref="A1:${String.fromCharCode(64 + en.length)}${Q.length}"/></worksheet>`],
  ]);
}
async function excel(): Promise<boolean> {
  const L = haqiqiy().sort((a, c) => (a.oxirgi < c.oxirgi ? 1 : -1)), toza = (h: string) => h.replace(/^\S+ /, "");
  const Q = [["Sana", "Ism", "Telefon", "Viloyat", "Shahar", "Soha", "Byudjet", "Boshlash", "Holat", "Muammo yoki sabab", "Nima dedi", "Shartnoma, oyiga $", "Qayerdan", "Video"],
    ...L.map((l) => [vaqt(l.oxirgi), l.d.ism!, "+" + l.tel, VIL[l.vil]!, l.joy, l.d.kim || "", l.d.byudjet || "", l.d.muddat || "", toza(HOLAT[l.h]!), l.h === "x" ? SABAB[l.sabab || ""] || "" : muMatn(l), l.izoh || "", l.h === "s" && l.summa ? String(l.summa) : "", l.d.manba || "", l.d.video || ""])];
  const f = new FormData(); f.set("chat_id", CHAT); f.set("caption", `Lidlar: ${L.length} ta`);
  f.set("document", new Blob([xlsx(Q, [18, 18, 16, 15, 20, 24, 20, 18, 16, 26, 40, 14, 18, 10])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `Lidlar ${new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)}.xlsx`);
  try { const r = await fetch(`${API}/bot${TOKEN}/sendDocument`, { method: "POST", body: f, signal: AbortSignal.timeout(20000) }), j: any = await r.json(); if (!j.ok) console.error("Telegram xato: sendDocument", j.error_code, j.description); return !!j.ok; }
  catch (e) { console.error("Excel ketmadi:", (e as Error).name); return false; }
}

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
  if (i >= 0) { const { h, hv, tar, mu, izoh, sabab, summa } = baza.lid[i]!; baza.lid[i] = { ...l, h, hv, tar, mu, izoh, sabab, summa }; } else baza.lid.push(l);
  saqla();
  if (Date.now() - (baza.kl || 0) > (KLAV_KUN - 20) * 864e5) void klaviatura("Pastdagi tugmalar yangilandi.");
  return true;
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
textarea,input,select{font:inherit;color:inherit;width:100%;border:0;border-radius:10px;background:var(--f2);padding:10px 12px;margin-top:8px;font-size:16px;resize:vertical}
.his{background:var(--f);border-radius:14px;margin:8px 12px;padding:14px}.his h2{font-size:17px;margin:0 0 8px}.his table{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}.his td,.his th{padding:7px 0;text-align:right;border-top:1px solid var(--f2);font-weight:400}.his th{color:var(--k);font-size:13px;border:0}.his td:first-child,.his th:first-child{text-align:left;overflow-wrap:anywhere;padding-right:8px}.his td:not(:first-child),.his th:not(:first-child){width:50px}.his p{margin:8px 0 0;color:var(--k);font-size:14px}
.tez{position:fixed;inset:0;display:grid;place-items:center;background:var(--f);font-size:22px;text-align:center;padding:24px}
</style></head><body><div id="ildiz"><p class="xabar">Yuklanmoqda</p></div>
<script>
const T=window.Telegram&&Telegram.WebApp,I=document.getElementById('ildiz');let B=null,vil='*',hol='*',ochiq=0,bet='l',dav='*',yakka=0,navbat=Promise.resolve();const P=new URLSearchParams(location.search);
const e=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function sora(o){const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({init:T?T.initData:'',k:P.get('k')||''},o))});if(!r.ok)throw r.status;return r.json()}
const xato=k=>k===403?"Bu oyna faqat botning ichidan ochiladi. Lid ostidagi «Hamma lidlar» tugmasini bosing.":"Internet uzildi. Qayta ochib ko'ring.";
const muddat=m=>m<60?m+' daqiqa':m<2880?Math.round(m/60)+' soat':Math.round(m/1440)+' kun';
function jadval(nom,L,k){const g={};for(const l of L){const q=l[k]||"Noma'lum";(g[q]=g[q]||[]).push(l)}const S=Object.entries(g).map(([q,a])=>[q,a.length,1,2,3].map((x,i)=>i<2?x:a.filter(l=>l.bos>=x).length)).sort((a,b)=>b[4]-a[4]||b[3]-a[3]||b[2]-a[2]||b[1]-a[1]).slice(0,20);
 return '<section class="his"><h2>'+nom+'</h2><table><tr><th></th><th>Ariza</th><th>🟢</th><th>📅</th><th>💰</th></tr>'+S.map(r=>'<tr>'+r.map(x=>'<td>'+e(x)+'</td>').join('')+'</tr>').join('')+'</table></section>'}
function hisobot(L){if(!L.length)return'<p class="xabar">Bu yerda hali lid yo\'q</p>';const n=x=>L.filter(l=>l.bos>=x).length,f=x=>Math.round(x/L.length*100)+'%',t=L.filter(l=>l.bir!=null).map(l=>l.bir).sort((a,b)=>a-b),pul=L.filter(l=>l.h==='s').reduce((a,l)=>a+l.summa,0),kut=L.filter(l=>l.h==='y').length;
 const Q=[['Ariza qoldirdi',L.length],["Qo'ng'iroq qilindi",L.length-kut],['Gaplashildi',n(1)],['Uchrashuv',n(2)],['Shartnoma',n(3)]];let s='<section class="his"><h2>Voronka</h2><table>'+Q.map(q=>'<tr><td>'+q[0]+'</td><td>'+q[1]+'</td><td>'+f(q[1])+'</td></tr>').join('')+'</table>';
 if(t.length)s+="<p>Birinchi qo'ng'iroqqacha odatda "+muddat(t[t.length>>1])+" o'tgan</p>";if(pul)s+='<p>Shartnomalar: oyiga $'+pul+'</p>';s+='</section>'+jadval('Qayerdan keldi',L,'manba')+jadval('Qaysi soha',L,'kim')+jadval('Qaysi byudjet',L,'byudjet');
 const N={};L.forEach(l=>{if(l.h!=='x')for(const q of l.mu)if(q!=='y')N[q]=(N[q]||0)+1});if(Object.keys(N).length)s+='<section class="his"><h2>Nima to\'sqinlik qilyapti</h2><table>'+Object.entries(N).sort((a,b)=>b[1]-a[1]).map(q=>'<tr><td>'+e(B.muammolar[q[0]])+'</td><td>'+q[1]+'</td></tr>').join('')+'</table></section>';
 const X=L.filter(l=>l.h==='x');if(X.length){s+='<section class="his"><h2>Nega mos kelmadi</h2><table>';const g={};X.forEach(l=>{const q=B.sabablar[l.sabab]||'Sababi yozilmagan';g[q]=(g[q]||0)+1});s+=Object.entries(g).sort((a,b)=>b[1]-a[1]).map(q=>'<tr><td>'+e(q[0])+'</td><td>'+q[1]+'</td></tr>').join('')+'</table></section>'}return s+'<section class="his"><div class="tug" style="margin-top:0"><button data-x="excel">Excel yuborish</button><button data-x="tugmalar">Pastki tugmalarni tiklash</button></div></section>'}
const tanlov=(id,nom,Q)=>'<p class="yoz"><label for="'+id+'">'+nom+'</label></p><select id="'+id+'">'+Q.map(q=>'<option value="'+e(q[0])+'">'+e(q[1])+'</option>').join('')+'</select>';
const maydon=(id,nom,x)=>'<p class="yoz"><label for="'+id+'">'+nom+'</label></p><input id="'+id+'" '+x+'>';
const oz=a=>a.map(q=>[q,q]);
function anketa(){return '<section class="his"><h2>Telefon yoki tanish orqali kelgan lid</h2>'+maydon('yt','Telefon','type="tel" inputmode="tel" placeholder="97 123 45 67"')+maydon('yi','Ism','placeholder="Ismi"')+tanlov('yk','Soha',[['','Tanlang']].concat(oz(['Tibbiyot','Ta\'lim','Go\'zallik','Restoran, kafe','Savdo, do\'kon','Qurilish','Psixolog','Boshqa soha'])))
 +tanlov('yv','Viloyat',[['s',B.vil.s],['q',B.vil.q],['b',B.vil.b],['n','Bilmayman']])+tanlov('yb','Byudjet',[['','Aytmadi']].concat(oz(['$500 gacha','$500 – 1 000','$1 000 – 1 500','$1 500 dan ko\'p'])))+tanlov('ym','Qayerdan keldi',oz(['Telefon qildi','Tanish orqali','Instagram','Telegram']))+tanlov('yh','Holat',Object.entries(B.holat).sort((a,b)=>(b[0]==='g')-(a[0]==='g')))
 +'<p class="yoz"><label for="yz">Nima dedi?</label></p><textarea id="yz" rows="2" maxlength="300"></textarea><p class="yoz">Nima muammo bo\'ldi?</p><div id="ymu" data-v="">'+muTug('','m')+'</div><div class="tug" style="grid-template-columns:1fr"><button class="asos" data-y="1">Saqlash</button></div></section>'}
const DAV={'0':'Bugun','1':'Kecha','7':'7 kun'};
const muTug=(m,a,id)=>'<div class="tug">'+Object.keys(B.muammolar).map(q=>'<button'+(q==='y'?' style="grid-column:1/-1"':'')+' data-m="'+q+'"'+(id?' data-id="'+id+'"':'')+' aria-pressed="'+m.includes(q)+'">'+e(B.muammolar[q])+'</button>').join('')+'</div>';
function savol(l){let s='';
 if(l.h==='x'){s+='<p class="yoz">Nega mos emas?</p><div class="tug">';for(const q in B.sabablar)s+='<button data-q="'+q+'" data-id="'+l.id+'" aria-pressed="'+(l.sabab===q)+'">'+e(B.sabablar[q])+'</button>';s+='</div>'}
 if(l.h==='s')s+='<p class="yoz"><label for="sm">Oyiga necha dollar?</label></p><input id="sm" type="number" inputmode="numeric" min="0" data-id="'+l.id+'" value="'+(l.summa||'')+'" placeholder="1000">';
 s+='<p class="yoz"><label for="iz">'+(l.h==='u'?'Qachon va qayerda uchrashasiz?':l.h==='q'?'Qachon qayta qo\'ng\'iroq qilasiz, nima dedi?':'Nima dedi?')+'</label></p><textarea id="iz" rows="3" maxlength="300" data-id="'+l.id+'" placeholder="Yozishingiz bilan saqlanadi">'+e(l.izoh)+'</textarea>';
 if('gqu'.includes(l.h))s+='<p class="yoz">Nima muammo bo\'ldi? Bir nechtasini bosish mumkin</p>'+muTug(l.mu,'m',l.id);return s}
const muTanla=(m,q)=>m.includes(q)?m.replace(q,''):q==='y'?'y':m.replace('y','')+q;
function bitta(l){qoy('<section class="lid" style="margin-top:12px"><div class="ich" style="padding-top:14px"><b style="font-size:20px">'+e(l.ism)+'</b><p class="yoz" style="margin:2px 0 0">'+e(B.holat[l.h])+', '+e([l.kim,l.joy||B.vil[l.vil]].filter(Boolean).join(', '))+'</p>'+savol(l)+'<div class="tug" style="margin-top:20px"><button data-r="1">Hamma lidlar</button><button class="asos" data-z="1">Tayyor</button></div></div></section>')}
function chiz(){if(yakka){const l=B.lid.find(q=>q.id===yakka);if(l)return bitta(l);yakka=0}
 const D=B.lid.filter(l=>dav==='*'||(dav==='7'?l.kun<7:l.kun===+dav)),V=D.filter(l=>vil==='*'||l.vil===vil),L=V.filter(l=>hol==='*'||l.h===hol);let s='<div class="bosh"><div class="qat">'+tab('s','l','Lidlar',bet)+tab('s','h','Hisobot',bet)+tab('s','q','➕ Lid qo\'shish',bet)+'</div><div class="qat">'+(dav!=='*'&&bet!=='q'?'<button data-c="1" aria-pressed="true" aria-label="'+DAV[dav]+' filtrini olib tashlash">'+DAV[dav]+' ✕</button>':'');
 const n=v=>D.filter(l=>l.vil===v).length;s+=tab('v','*','Hammasi '+D.length,vil);for(const v in B.vil)if(n(v)||v==='s'||v==='q')s+=tab('v',v,B.vil[v]+' '+n(v),vil);
 if(bet==='q')return qoy(s.slice(0,s.lastIndexOf('<div class="qat">'))+'</div>'+anketa());
 if(bet==='h')return qoy(s+'</div></div>'+hisobot(V));
 s+='</div><div class="qat">'+tab('f','*','Har qanday holat',hol);for(const h in B.holat){const k=V.filter(l=>l.h===h).length;if(k||h===hol)s+=tab('f',h,B.holat[h]+' '+k,hol)}s+='</div></div>';
 if(!L.length)s+='<p class="xabar">Bu bo\'limda lid yo\'q</p>';
 for(const l of L){s+='<section class="lid"><button class="ust" data-o="'+l.id+'" aria-expanded="'+(ochiq===l.id)+'"><span class="h">'+e(B.holat[l.h])+'</span><b>'+e(l.ism)+'</b><span>'+e([l.kim,l.joy||B.vil[l.vil],l.vaqt].filter(Boolean).join(', '))+'</span></button>';
  if(ochiq===l.id){s+='<div class="ich"><dl>';for(const q of l.q)s+='<dt>'+e(q[0])+'</dt><dd>'+e(q[1])+'</dd>';s+='</dl><div class="tug"><a class="asos" href="tel:+'+l.tel+'">Qo\'ng\'iroq</a><button data-t="'+l.tel+'">Telegramda yozish</button></div><p class="yoz">Holat</p><div class="tug">';
   for(const h in B.holat)s+='<button data-h="'+h+'" data-id="'+l.id+'" aria-pressed="'+(l.h===h)+'">'+e(B.holat[h])+'</button>';s+='</div>';
   s+=savol(l);
   s+='<p class="yoz">Viloyat</p><div class="tug uch">';
   for(const v of ['s','q','b'])s+='<button data-l="'+v+'" data-id="'+l.id+'" aria-pressed="'+(l.vil===v)+'">'+e(B.vil[v])+'</button>';s+='</div></div>'}
  s+='</section>'}
 qoy(s)}
function qoy(s){const x=[...document.querySelectorAll('.qat')].map(q=>q.scrollLeft);I.innerHTML=s;document.querySelectorAll('.qat').forEach((q,i)=>q.scrollLeft=x[i]||0)}
const tab=(k,v,m,t)=>'<button data-'+k+'="'+v+'" aria-pressed="'+(t===v)+'">'+e(m)+'</button>';
I.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b||!B)return;const d=b.dataset;
 if(d.z||d.r){oxir();return navbat.then(k=>{if(k===false)return;if(d.r){yakka=0;ochiq=0;chiz()}else if(T)T.close()})}if(d.c){dav='*';return chiz()}
 if(d.x)return amal({amal:d.x},true,d.x==='excel'?'Excel botga yuborildi':'Pastki tugmalar tiklandi');
 if(d.m&&!d.id){const u=document.getElementById('ymu'),v=muTanla(u.dataset.v,d.m);u.dataset.v=v;u.querySelectorAll('[data-m]').forEach(q=>q.setAttribute('aria-pressed',v.includes(q.dataset.m)));return}
 if(d.m){const l=B.lid.find(q=>q.id===+d.id);l.mu=muTanla(l.mu,d.m);document.querySelectorAll('[data-m]').forEach(q=>q.setAttribute('aria-pressed',l.mu.includes(q.dataset.m)));return amal({amal:'muammo',id:l.id,m:l.mu})}
 if(d.s){bet=d.s;ochiq=0;chiz();return scrollTo(0,0)}if(d.v){vil=d.v;hol='*';ochiq=0;return chiz()}if(d.f){hol=d.f;ochiq=0;return chiz()}if(d.o){ochiq=ochiq===+d.o?0:+d.o;return chiz()}
 if(d.y){const q=i=>document.getElementById(i).value;if(q('yt').replace(/\D/g,'').replace(/^998(?=\d{9}$)/,'').length!==9){const m='Raqamni to\'liq kiriting: 97 123 45 67';return T&&T.showAlert?T.showAlert(m):alert(m)}
  return amal({amal:'yangi',tel:q('yt'),ism:q('yi'),kim:q('yk'),v:q('yv'),byudjet:q('yb'),manba:q('ym'),h:q('yh'),izoh:q('yz'),mu:document.getElementById('ymu').dataset.v},true)}
 if(d.t){const u='https://t.me/+'+d.t;return T&&T.openTelegramLink?T.openTelegramLink(u):open(u)}
 const o=d.h?{amal:'holat',h:d.h}:d.l?{amal:'viloyat',v:d.l}:d.q?{amal:'sabab',s:d.q}:null;if(o)amal(Object.assign(o,{id:+d.id}),true)});
I.addEventListener('change',ev=>{const t=ev.target;if(t.id==='iz')amal({amal:'izoh',id:+t.dataset.id,t:t.value});if(t.id==='sm')amal({amal:'summa',id:+t.dataset.id,n:t.value})});
const oxir=()=>{clearTimeout(kech);const t=document.getElementById('iz'),n=document.getElementById('sm'),l=t&&B.lid.find(q=>q.id===+t.dataset.id);if(l&&t.value.trim()!==(l.izoh||''))amal({amal:'izoh',id:l.id,t:t.value});if(l&&n&&+n.value!==(l.summa||0))amal({amal:'summa',id:l.id,n:n.value})};
let kech;I.addEventListener('input',ev=>{clearTimeout(kech);const t=ev.target;kech=setTimeout(()=>t.dispatchEvent(new Event('change',{bubbles:true})),700)});
function amal(o,yangi,xb){navbat=navbat.then(async()=>{try{B=await sora(o);if(B.yangi){bet='l';vil='*';hol='*';ochiq=B.yangi;scrollTo(0,0)}if(yangi){if(T&&T.HapticFeedback)T.HapticFeedback.notificationOccurred('success');chiz();if(xb&&T&&T.showAlert)T.showAlert(xb)}return true}catch(k){if(T&&T.showAlert)T.showAlert(xato(k));return false}})}
(async()=>{if(T){T.ready();T.expand()}const p=P,h=(p.get('h')||'').split(':'),bb=p.get('b')||'';
 try{if(h.length===2){B=await sora({amal:'holat',id:+h[0],h:h[1]});const l=B.lid.find(q=>q.id===+h[0])||B.test;if(!'yk'.includes(h[1])&&!B.test){yakka=+h[0];return chiz()}I.innerHTML='<div class="tez"><div><b>'+e(l?l.ism:'')+'</b><br>'+e(B.holat[h[1]]||'')+'</div></div>';if(T&&T.HapticFeedback)T.HapticFeedback.notificationOccurred('success');setTimeout(()=>{if(T)T.close()},650);return}
  if(bb==='x'){await sora({amal:'excel'});I.innerHTML='<div class="tez"><div>Excel botga yuborildi</div></div>';setTimeout(()=>{if(T)T.close()},900);return}
  if(DAV[p.get('d')])dav=p.get('d');if(p.get('f'))hol=p.get('f');if(bb==='h'||bb==='q')bet=bb;
  B=await sora({amal:'royxat'});const id=+(p.get('id')||0);if(id)ochiq=id;chiz()}catch(k){I.innerHTML='<p class="xabar">'+xato(k)+'</p>'}})();
</script></body></html>`;

Bun.serve({
  port: Number(Bun.env.PORT) || 3000,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method === "GET" && url.pathname === "/app") return new Response(OYNA, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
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
// yangi ko'rinish birinchi marta yoqilganda: oldingi lidlar ham shu shaklga o'tadi va pastki tugmalar almashadi
if (TOKEN && CHAT && DOMEN && !baza.kl) void (async () => {
  for (const l of baza.lid) if (l.d.qol || l.d.manba === "Telefon qildi") {
    l.d.qol = "1"; if (l.vil === "n") l.vil = "s"; if (!l.mu && /qimmat/i.test(l.izoh || "")) l.mu = "n";
  }
  saqla();
  for (const l of [...baza.lid]) if (l.m) await almashtir(l.m, karta(l), tugmalar(l));
  await klaviatura("Pastdagi tugmalar yangilandi: endi ular reklama lidlarini ochadi. Instagram lidlari chapdagi Menu ichida.");
})();
if (TOKEN && CHAT && baza.kl) void kokTugma();
if (TOKEN && CHAT) void chatdan().catch((e) => console.error("chatdan xato:", String(e)));
console.log("bugun-leads ishga tushdi, lidlar:", baza.lid.length, existsSync(FAYL) ? "" : "(baza hali bo'sh)");
