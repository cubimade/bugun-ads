// Lid boti yuklovchisi. Asl kod: github.com/cubimade/bugun-ads, `bot` shoxi, bot.ts
// BOT_URL — aniq commit'dagi fayl, BOT_SHA — uning sha256 izi. Iz mos kelmasa, oxirgi ishlagan nusxa ochiladi
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const D = Bun.env.DATA_DIR || "/data", SHA = Bun.env.BOT_SHA || "", OX = `${D}/kod/oxirgi.txt`;
const iz = (m: string) => new Bun.CryptoHasher("sha256").update(m).digest("hex");
mkdirSync(`${D}/kod`, { recursive: true });
const yangi = `${D}/kod/${SHA}.ts`;
if (SHA && !existsSync(yangi)) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(Bun.env.BOT_URL!, { signal: AbortSignal.timeout(10000) }), m = await r.text();
      if (r.ok && iz(m) === SHA) { writeFileSync(yangi, m); break; }
      console.error("kod olinmadi yoki izi mos emas:", r.status, iz(m).slice(0, 12));
    } catch (e) { console.error("kod olinmadi:", (e as Error).name); }
    await Bun.sleep(1500);
  }
}
const oxirgi = existsSync(OX) ? readFileSync(OX, "utf8") : "";
const fayl = existsSync(yangi) ? yangi : oxirgi;
if (!fayl) throw new Error("bot kodi yo'q");
console.log("kod:", fayl.split("/").at(-1)!.slice(0, 12), fayl === yangi ? "" : "(oxirgi ishlagan nusxa)");
try { await import(fayl); if (fayl !== oxirgi) writeFileSync(OX, fayl); }
catch (e) { console.error("kod ishlamadi:", String(e)); if (!oxirgi || oxirgi === fayl) throw e; await import(oxirgi); }
