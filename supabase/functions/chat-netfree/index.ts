// גשר בין אתר הצאט (https://shmuel-lamed.github.io/chat/) ל-Worker של הקו, כי נטפרי חוסם workers.dev.
// הדפדפן שולח את האסימון בפרמטר token ואת הגוף כ-text/plain (בלי preflight),
// והגשר מעביר ל-Worker: /chatsite/<פעולה> עם הכותרת x-chat-token. לא נשמר כאן כלום.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const TARGET = "https://yemot-mail.smwlyqswkwt232.workers.dev/chatsite/";
const GH_ORIGIN = "https://shmuel-lamed.github.io";
const FN = "/chat-netfree";
const OPS = /^\/(login|logout|spaces|messages|thread|file|read|send|summary|mute|react|edit|delete|people|dm|members|reactors|group|addmember|removemember|leave|rename|unread|pin|claude_send|claude_history|claude_upload|browse|join|invites|decline|icons|pic|spaceinfo|spaceset|setrole|person)$/;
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
  "access-control-allow-headers": "content-type",
  "access-control-expose-headers": "content-disposition, x-chat-partial",
  "access-control-max-age": "86400",
  "vary": "Origin",
});
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors(), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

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
      const r = await fetch(src, { redirect: "follow" });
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
  const token = u.searchParams.get("token") || "";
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
