// גשר בין אתר הצאט (https://shmuel-lamed.github.io/chat/) ל-Worker של הקו, כי נטפרי חוסם workers.dev.
// הדפדפן שולח את האסימון בפרמטר token ואת הגוף כ-text/plain (בלי preflight),
// והגשר מעביר ל-Worker: /chatsite/<פעולה> עם הכותרת x-chat-token. לא נשמר כאן כלום.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const TARGET = "https://yemot-mail.smwlyqswkwt232.workers.dev/chatsite/";
const GH_ORIGIN = "https://shmuel-lamed.github.io";
const FN = "/chat-netfree";
const OPS = /^\/(login|logout|spaces|messages|thread|file|read|send|summary|mute|react|edit|delete|people|dm|members|reactors|group|addmember|removemember|leave|rename|unread|pin|claude_send|claude_history|claude_upload|browse|join|invites|decline|icons|pic|spaceinfo|spaceset|setrole|person|link)$/;
// תמונות פרופיל וסמלים: רק מהשרתים של גוגל
const PIC_HOST = /^(?:[a-z0-9-]+\.)*googleusercontent\.com$|^(?:fonts|www)\.gstatic\.com$/;
const PIC_MAX = 2 * 1024 * 1024;
// ערבול: כל בייט עובר XOR עם מפתח לפי המיקום שלו בקובץ, כדי שהטקסט לא יזוהה כתמונה או כווידאו. האתר מחזיר לקדמותו.
const mask = (u: Uint8Array, start: number) => { for (let k = 0; k < u.length; k++) u[k] ^= ((start + k) * 13 + 91) & 255; return u; };
const toB64 = (u: Uint8Array) => { let bin = ""; for (let k = 0; k < u.length; k += 0x8000) bin += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(bin); };
const fromB64 = (t: string) => { const bin = atob(t), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u; };

const cors = () => ({
  "access-control-allow-origin": GH_ORIGIN,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-chat-token",
  "access-control-expose-headers": "content-disposition, x-chat-partial",
  "access-control-max-age": "86400",
  "vary": "Origin",
});
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors(), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// ---- link: תצוגה מקדימה לקישור (כותרת, תיאור ותמונה קטנה). רק למי שמחובר לאתר, ורק לכתובות ציבוריות.
const LINK_HTML = 768 * 1024, LINK_PIC = 2 * 1024 * 1024, LINK_WAIT = 9000, LINK_HOPS = 5;
const LINK_UA = "Mozilla/5.0 (compatible; LinkPreview/1.0)";
class LinkError extends Error { why: string; constructor(why: "private" | "missing" | "none" | "net") { super(why); this.why = why; } }

// כתובות פנימיות, מקומיות ושמורות: לא פונים אליהן
function ipBlocked(ip: string): boolean {
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113);
  }
  // IPv6: רק הטווח הציבורי 2000::/3, בלי 6to4, Teredo ודוגמאות (שיכולים להוביל לכתובת פנימית)
  const x = ip.toLowerCase();
  return !/^[23][0-9a-f]{3}:/.test(x) || /^(2002:|2001:(0{0,4}:|db8:))/.test(x);
}
async function hostOk(host: string): Promise<boolean> {
  const h = host.toLowerCase().replace(/\.$/, "");
  // כתובת IP ישירה (גם IPv6 בסוגריים) ושמות פנימיים לא מקבלים תצוגה מקדימה
  if (h.startsWith("[") || /^[\d.]+$/.test(h) || !h.includes(".") || /\.(local|localhost|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(h)) return false;
  const ask = async (type: string) => {
    const r = await fetch("https://dns.google/resolve?type=" + type + "&name=" + encodeURIComponent(h), { signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    return ((j.Answer || []) as { type: number; data: string }[]).filter((x) => x.type === 1 || x.type === 28).map((x) => x.data);
  };
  const ips = (await Promise.all([ask("A"), ask("AAAA")])).flat();
  return ips.length > 0 && !ips.some(ipBlocked);
}
// הורדה עם בדיקת הכתובת בכל הפניה, בלי עוגיות ובלי האסימון של האתר
async function safeGet(start: string, accept: string, signal: AbortSignal): Promise<{ r: Response; url: URL }> {
  let url = new URL(start);
  for (let hop = 0; hop <= LINK_HOPS; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password || !(await hostOk(url.hostname))) throw new LinkError("none");
    if (/^(accounts\.google\.com|login\.(microsoftonline|live)\.com)$/.test(url.hostname)) throw new LinkError("private");
    const r = await fetch(url, { redirect: "manual", signal, headers: { accept, "user-agent": LINK_UA, "accept-language": "he,en;q=0.8" } });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!to) return { r, url };
    await r.body?.cancel();
    url = new URL(to, url);
  }
  throw new LinkError("none");
}
async function readUpTo(r: Response, max: number, cut: boolean): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = []; let n = 0;
  const rd = r.body?.getReader(); if (!rd) return new Uint8Array(0);
  while (true) {
    const { done, value } = await rd.read(); if (done) break;
    parts.push(value); n += value.length;
    if (n > max) { await rd.cancel(); if (!cut) return null; break; }
  }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return cut ? all.subarray(0, max) : all;
}
const typeOf = (r: Response) => (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
const picType = (u: Uint8Array) => u[0] === 0x89 && u[1] === 0x50 ? "image/png" : u[0] === 0xff && u[1] === 0xd8 ? "image/jpeg" : u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 ? "image/gif" : u[0] === 0x52 && u[1] === 0x49 && u[8] === 0x57 && u[9] === 0x45 ? "image/webp" : "";
async function thumbOf(src: string, signal: AbortSignal) {
  try {
    const { r } = await safeGet(src, "image/webp,image/png,image/jpeg,image/gif", signal);
    if (!r.ok) { await r.body?.cancel(); return null; }
    const bytes = await readUpTo(r, LINK_PIC, false), type = bytes ? picType(bytes) : "";
    return bytes && type ? { data: toB64(mask(bytes, 0)), type, x: 1 } : null;
  } catch { return null; }
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", middot: "·" };
const unent = (t: string) => t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (m, d, h, n) => { if (n) return ENT[n.toLowerCase()] ?? m; const c = d ? Number(d) : parseInt(h, 16); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ""; });
const clip = (t: unknown, n: number) => { const s = unent(String(t ?? "")).replace(/\s+/g, " ").trim(), a = [...s]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : s; };
function htmlMeta(u: Uint8Array, ctype: string) {
  // קידוד: מהכותרת או מה-meta (באתרים ישנים בעברית: windows-1255)
  const head = new TextDecoder("latin1").decode(u.subarray(0, 4096));
  const cs = /charset=["']?([\w-]+)/i.exec(ctype)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] || "utf-8";
  let html: string; try { html = new TextDecoder(cs).decode(u); } catch { html = new TextDecoder().decode(u); }
  const meta: Record<string, string> = {};
  for (const m of html.matchAll(/<meta\s[^>]*>/gi)) {
    const at: Record<string, string> = {};
    for (const a of m[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) at[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    const k = (at.property || at.name || at.itemprop || "").toLowerCase();
    if (k && at.content && !(k in meta)) meta[k] = at.content;
  }
  return { meta, title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "" };
}
// שירותים שיש להם ממשק רשמי למידע על קישור (oEmbed)
const OEMBED: [RegExp, string][] = [
  [/^(?:(?:www|m|music)\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)$/, "https://www.youtube.com/oembed?format=json&url="],
  [/^(?:www\.|player\.)?vimeo\.com$/, "https://vimeo.com/api/oembed.json?url="],
  [/^open\.spotify\.com$/, "https://open.spotify.com/oembed?url="],
  [/^(?:www\.)?loom\.com$/, "https://www.loom.com/v1/oembed?url="],
];
async function linkInfo(raw: string) {
  const src = new URL(raw), signal = AbortSignal.timeout(LINK_WAIT);
  const oe = OEMBED.find(([re]) => re.test(src.hostname));
  if (oe) {
    const { r } = await safeGet(oe[1] + encodeURIComponent(src.href), "application/json", signal);
    if (r.ok && typeOf(r).includes("json")) {
      const j = await r.json();
      return { title: clip(j.title, 200), desc: "", by: clip(j.author_name, 80), site: clip(j.provider_name, 60), thumb: j.thumbnail_url ? await thumbOf(String(j.thumbnail_url), signal) : null };
    }
    await r.body?.cancel();
    if (r.status === 401 || r.status === 403) throw new LinkError("private");
    // 404/400 בכתובת שאינה פריט (ערוץ, דף הבית): ממשיכים לדף עצמו
    if (/^\/(watch|shorts\/|live\/|embed\/|share\/|track\/|album\/|playlist|episode\/|show\/|\d+)/.test(src.pathname) || src.hostname === "youtu.be") throw new LinkError("missing");
  }
  const google = /^(drive|docs)\.google\.com$/.test(src.hostname);
  const { r, url } = await safeGet(src.href, "text/html,application/xhtml+xml,*/*;q=0.5", signal);
  if (!r.ok) {
    await r.body?.cancel();
    throw new LinkError(r.status === 401 || (google && r.status === 403) ? "private" : r.status === 404 || r.status === 410 ? "missing" : "none");
  }
  const type = typeOf(r), site = url.hostname.replace(/^www\./, "");
  if (!/^(text\/html|application\/xhtml\+xml)$/.test(type)) {
    // קישור ישיר לקובץ: שם, סוג וגודל. תמונה מוצגת, וכל השאר לא יורד
    let name = url.pathname.split("/").pop() || site; try { name = decodeURIComponent(name); } catch { /* שם לא מקודד */ }
    const size = Number(r.headers.get("content-length")) || 0;
    let thumb = null;
    if (/^image\//.test(type)) { const b = await readUpTo(r, LINK_PIC, false), t = b ? picType(b) : ""; if (b && t) thumb = { data: toB64(mask(b, 0)), type: t, x: 1 }; }
    else await r.body?.cancel();
    return { title: clip(name, 200), desc: "", by: "", site, file: type || "application/octet-stream", size, thumb };
  }
  const { meta, title } = htmlMeta((await readUpTo(r, LINK_HTML, true))!, r.headers.get("content-type") || "");
  const t = clip(meta["og:title"] || meta["twitter:title"] || title, 200);
  if (!t) throw new LinkError("none");
  let thumb = null;
  const img = meta["og:image:secure_url"] || meta["og:image"] || meta["twitter:image"] || meta["twitter:image:src"];
  if (img) { try { thumb = await thumbOf(new URL(unent(img), url).href, signal); } catch { /* כתובת תמונה לא תקינה */ } }
  return { title: t, desc: google ? "" : clip(meta["og:description"] || meta["twitter:description"] || meta.description, 300), by: "", site: clip(meta["og:site_name"], 60) || site, thumb };
}
// אסימון תקף נזכר לכמה דקות (בזיכרון בלבד), כדי לא לשאול את השרת על כל קישור
const okTokens = new Map<string, number>();
async function signedIn(token: string): Promise<boolean> {
  if (!token) return false;
  if ((okTokens.get(token) || 0) > Date.now()) return true;
  // השרת בודק את האסימון לפני שהוא בודק את שם הפעולה: 401 פירושו שלא מחוברים, ו-404 שמחוברים
  const r = await fetch(TARGET + "link", { headers: { origin: GH_ORIGIN, "x-chat-token": token }, redirect: "manual" });
  await r.body?.cancel();
  if (r.status === 401) return false;
  if (r.status !== 404) throw new LinkError("net");
  if (okTokens.size > 200) okTokens.clear();
  okTokens.set(token, Date.now() + 5 * 60000);
  return true;
}
async function linkOp(req: Request, token: string): Promise<Response> {
  if (req.method !== "POST") return json({ error: "שיטה לא מורשית" }, 405);
  try {
    if (!(await signedIn(token))) return json({ error: "צריך להיכנס מחדש" }, 401);
    const raw = await req.text();
    let u = ""; try { u = String(JSON.parse(raw).u || ""); if (raw.length > 8192 || !/^https?:$/.test(new URL(u).protocol)) u = ""; } catch { u = ""; }
    if (!u) return json({ error: "כתובת לא תקינה" }, 400);
    return json(await linkInfo(u));
  } catch (e) {
    // הסיבה חוזרת כתשובה רגילה, כדי שהאתר יציג הודעה מתאימה. הכתובת עצמה לא נרשמת ביומן
    return json({ fail: e instanceof LinkError ? e.why : "net" });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors() });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "שיטה לא מורשית" }, 405);
  const u = new URL(req.url);
  const i = u.pathname.indexOf(FN);
  let rest = i >= 0 ? u.pathname.slice(i + FN.length) : u.pathname;
  if (!rest.startsWith("/")) rest = "/" + rest;
  if (!OPS.test(rest)) return json({ error: "לא נמצא" }, 404);
  // pic: הגשר מוריד תמונת פרופיל ומחזיר אותה כטקסט (base64 ב-JSON), כדי שהאתר לא יוריד קובץ תמונה
  if (rest === "/pic") {
    let src: URL;
    try { src = new URL(u.searchParams.get("u") || ""); } catch { return json({ error: "כתובת לא תקינה" }, 400); }
    if (src.protocol !== "https:" || !PIC_HOST.test(src.hostname)) return json({ error: "כתובת לא מורשית" }, 400);
    try {
      const r = await fetch(src, { redirect: "error" });
      const fin = new URL(r.url || src.href);
      if (!r.ok || fin.protocol !== "https:" || !PIC_HOST.test(fin.hostname)) return json({ error: "התמונה לא נטענה" }, 502);
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!/^image\/(png|jpe?g|gif|webp)$/.test(type)) return json({ error: "סוג לא נתמך" }, 415);
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.byteLength > PIC_MAX) return json({ error: "התמונה גדולה מדי" }, 413);
      return new Response(JSON.stringify({ data: toB64(mask(bytes, 0)), type, x: 1 }), { headers: { ...cors(), "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=86400" } });
    } catch (e) {
      console.error(e);
      return json({ error: "התמונה לא נטענה" }, 502);
    }
  }
  const token = req.headers.get("x-chat-token") || u.searchParams.get("token") || "";
  if (token.length > 256) return json({error:"בקשה לא תקינה"},400);
  if (rest === "/link") return await linkOp(req, token);
  u.searchParams.delete("token");
  const up = new URL(TARGET + rest.slice(1));
  for (const [k, v] of u.searchParams) up.searchParams.append(k, v);
  const headers = new Headers({ origin: GH_ORIGIN });
  if (token) headers.set("x-chat-token", token);
  let body: Uint8Array | undefined;
  if (req.method === "POST") { headers.set("content-type", "application/json"); body = new Uint8Array(await req.arrayBuffer()); }
  try {
    const r = await fetch(up, { method: req.method, headers, body, redirect: "manual" });
    const out = new Headers(cors());
    out.set("x-content-type-options", "nosniff");
    out.set("content-type", r.headers.get("content-type") || "application/json; charset=utf-8");
    const cd = r.headers.get("content-disposition");
    if (cd) out.set("content-disposition", cd);
    // מצב טקסט של קובץ (b64=1): מערבלים את החלק לפני שהוא יוצא לדפדפן
    if (rest === "/file" && u.searchParams.get("b64") === "1" && r.ok && (r.headers.get("content-type") || "").includes("json")) {
      const j = await r.json();
      if (typeof j.data === "string" && !j.x) { j.data = toB64(mask(fromB64(j.data), Number(j.start) || 0)); j.x = 1; }
      out.set("cache-control", "no-store");
      return new Response(JSON.stringify(j), { status: r.status, headers: out });
    }
    // A bounded range response is delivered as a complete HTTP response to the browser.
    if (rest === "/file" && r.status === 206 && u.searchParams.has("range")) {
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength > 4 * 1024 * 1024) return json({error:"חלק קובץ גדול מדי"},502);
      out.set("x-chat-partial","1");
      return new Response(bytes,{status:200,headers:out});
    }
    out.set("cache-control", "no-store");
    return new Response(r.body, { status: r.status, headers: out });
  } catch (e) {
    console.error(e);
    return json({ error: "שגיאת חיבור לשרת" }, 502);
  }
});
