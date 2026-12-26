// סימולציה: פעולת link בגשר (תצוגה מקדימה לקישורים), עם רשת מדומה. הרצה: node test/sim-link.mjs (Node 22.18 ומעלה)
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let handler;
globalThis.Deno = { serve: (h) => { handler = h; } };
const dir = mkdtempSync(join(tmpdir(), "bridge-")), file = join(dir, "bridge.mts");
writeFileSync(file, readFileSync(new URL("../supabase/functions/chat-netfree/index.ts", import.meta.url), "utf8").replace(/^import "jsr:.*$/m, ""));
await import(pathToFileURL(file)); rmSync(dir, { recursive: true });

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3]);
const DNS = { "evil.example.com": ["10.0.0.5"], "six.example.com": ["fd00::1"], "mapped.example.com": ["::ffff:127.0.0.1"], "none.example.com": [] };
const html = (b, type = "text/html; charset=utf-8", o = {}) => new Response(b, { headers: { "content-type": type }, ...o });
const win1255 = (s) => Uint8Array.from([...s].map((c) => { const n = c.charCodeAt(0); return n >= 0x5d0 ? n - 0x5d0 + 0xe0 : n; }));
let log = [];
const pages = {
  "https://site.example.com/a": () => html(`<title>x</title><meta content="כותרת &amp; עוד &#1513;" property='og:title'><meta property="og:description" content="תיאור"><meta property="og:image" content="/p.png?a=1&amp;b=2"><meta property="og:site_name" content="אתר">`),
  "https://site.example.com/p.png?a=1&b=2": () => new Response(PNG, { headers: { "content-type": "image/png" } }),
  "https://old.example.com/": () => html(win1255('<meta charset="windows-1255"><title>שלום עולם</title>'), "text/html"),
  "https://empty.example.com/": () => html("<p>אין כותרת</p>"),
  "https://hop.example.com/": () => new Response(null, { status: 302, headers: { location: "https://evil.example.com/secret" } }),
  "https://loop.example.com/": () => new Response(null, { status: 302, headers: { location: "https://loop.example.com/" } }),
  "https://svg.example.com/": () => html('<title>s</title><meta property="og:image" content="https://svg.example.com/i.png">'),
  "https://svg.example.com/i.png": () => new Response("<svg onload=alert(1)>", { headers: { "content-type": "image/png" } }),
  "https://files.example.com/%D7%93%D7%95%D7%97.pdf": () => new Response("%PDF-1.4", { headers: { "content-type": "application/pdf", "content-length": "2048" } }),
  "https://drive.google.com/file/d/PRIV/view": () => new Response(null, { status: 302, headers: { location: "https://accounts.google.com/ServiceLogin" } }),
  "https://drive.google.com/file/d/GONE/view": () => html("", undefined, { status: 404 }),
  "https://docs.google.com/document/d/PUB/edit": () => html('<meta property="og:title" content="מסמך ציבורי"><meta property="og:description" content="Google Docs">'),
};
const oembed = { "https://www.youtube.com/watch?v=ok": { title: "סרטון", author_name: "ערוץ", provider_name: "YouTube", thumbnail_url: "https://site.example.com/p.png?a=1&b=2" } };
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(String(input)); log.push(u.href);
  if (u.hostname === "dns.google") { const n = u.searchParams.get("name"), a = u.searchParams.get("type") === "A"; return Response.json({ Answer: (DNS[n] || ["93.184.216.34"]).filter((x) => a !== x.includes(":")).map((data) => ({ type: a ? 1 : 28, data })) }); }
  if (u.hostname.endsWith("workers.dev")) { const t = init.headers["x-chat-token"]; return Response.json({ error: "" }, { status: t === "good" ? 404 : t === "down" ? 500 : 401 }); }
  assert(!JSON.stringify(init.headers).includes("good"), "", true);
  if (u.pathname === "/oembed") { const q = u.searchParams.get("url"); return oembed[q] ? Response.json(oembed[q]) : new Response("Unauthorized", { status: q.includes("priv") ? 401 : 404 }); }
  if (pages[u.href]) return pages[u.href]();
  throw new Error("unmocked " + u.href);
};
function assert(c, m, quiet) { if (!c) { console.error("FAIL:", m || "האסימון דלף החוצה"); process.exit(1); } if (!quiet) console.log("ok -", m); }
const raw = (body, token = "good", method = "POST") => handler(new Request("https://x.supabase.co/functions/v1/chat-netfree/link", { method, headers: token ? { "x-chat-token": token } : {}, body: method === "POST" ? body : undefined }));
const link = async (u) => { log = []; return (await raw(JSON.stringify({ u }))).json(); };

assert((await raw('{"u":"https://site.example.com/a"}', "")).status === 401, "בלי כניסה – חסום");
assert((await raw('{"u":"https://site.example.com/a"}', "bad")).status === 401, "אסימון לא תקף – חסום");
assert(!log.some((x) => x.includes("example.com")), "בלי כניסה הגשר לא פונה לאתר המקושר");
assert((await (await raw('{"u":"https://site.example.com/a"}', "down")).json()).fail === "net", "השרת לא זמין – לא נחשב כמחובר");
assert((await raw("", "good", "GET")).status === 405, "רק POST, כדי שהכתובת לא תירשם ביומן");
for (const b of ["", "{}", '{"u":"javascript:alert(1)"}', '{"u":"file:///etc/passwd"}']) assert((await raw(b)).status === 400, "בקשה לא תקינה נדחית: " + (b || "ריק"));

const a = await link("https://site.example.com/a");
assert(a.title === "כותרת & עוד ש" && a.desc === "תיאור" && a.site === "אתר", "כותרת, תיאור ושם האתר");
assert(a.thumb.type === "image/png" && a.thumb.x === 1 && !atob(a.thumb.data).includes("PNG"), "התמונה חוזרת כטקסט מערבל");
assert([...atob(a.thumb.data)].every((c, i) => (c.charCodeAt(0) ^ ((i * 13 + 91) & 255)) === PNG[i]), "והבייטים חוזרים לקדמותם");
assert((await link("https://old.example.com/")).title === "שלום עולם", "קידוד windows-1255");
assert((await link("https://empty.example.com/")).fail === "none", "דף בלי כותרת – אין תצוגה");
assert((await link("https://svg.example.com/")).thumb === null, "קובץ שמתחזה לתמונה לא מוחזר");
const f = await link("https://files.example.com/%D7%93%D7%95%D7%97.pdf");
assert(f.title === "דוח.pdf" && f.file === "application/pdf" && f.size === 2048, "קישור ישיר לקובץ: שם, סוג וגודל");

for (const u of ["http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://localhost/", "https://db.internal/", "https://evil.example.com/", "https://six.example.com/", "https://mapped.example.com/", "https://none.example.com/", "https://site.example.com:8080/a", "https://u:p@site.example.com/a"]) {
  const r = await link(u);
  assert(r.fail === "none" && !log.some((x) => !x.startsWith("https://dns.google/")), "כתובת לא ציבורית נחסמת: " + u);
}
assert((await link("https://hop.example.com/")).fail === "none" && !log.includes("https://evil.example.com/secret"), "הפניה לכתובת פנימית נחסמת");
assert((await link("https://loop.example.com/")).fail === "none", "לולאת הפניות נעצרת");

const y = await link("https://www.youtube.com/watch?v=ok");
assert(y.title === "סרטון" && y.by === "ערוץ" && y.thumb, "YouTube: שם, ערוץ ותמונה");
assert((await link("https://www.youtube.com/watch?v=priv")).fail === "private", "YouTube: סרטון פרטי");
assert((await link("https://youtu.be/gone")).fail === "missing", "YouTube: סרטון שנמחק");
assert((await link("https://drive.google.com/file/d/PRIV/view")).fail === "private", "Drive: קובץ פרטי");
assert((await link("https://drive.google.com/file/d/GONE/view")).fail === "missing", "Drive: קובץ שנמחק");
assert((await link("https://docs.google.com/document/d/PUB/edit")).title === "מסמך ציבורי", "Docs: מסמך ציבורי");

const other = await handler(new Request("https://x.supabase.co/functions/v1/chat-netfree/nope"));
assert(other.status === 404, "פעולה לא מוכרת – 404, כמו קודם");
console.log("הכול תקין");
