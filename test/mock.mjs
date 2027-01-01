// שרת מדומה לבדיקות הדפדפן: מגיש את האתר מקומית, ועונה במקום הגשר ב-Supabase. שום בקשה לא יוצאת לרשת.
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../", import.meta.url);
export const srv = createServer(async (q, r) => { try { const p = new URL(q.url, "http://x").pathname; const f = p === "/" ? "/index.html" : p; const d = await readFile(new URL("." + f, root)); r.setHeader("content-type", f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css" : "text/plain"); r.end(d); } catch { r.statusCode = 404; r.end(); } }).listen(0);
export const url = `http://localhost:${srv.address().port}/`;
export const browser = await chromium.launch({ channel: "chromium" });
export const ago = (m) => new Date(Date.now() - m * 6e4).toISOString();
export const ctl = { delay: {}, fail: {}, calls: [], errors: [], n: {} };
const LONG = "שורה ארוכה מאוד של טקסט שנועדה לבדוק איך ההודעה נשברת בתוך הבועה כשהיא מגיעה לסוף הרוחב המותר. ";
let n = 0; const msg = (sp, text, o = {}) => ({ id: `${sp}/messages/m${++n}`, who: "דני כהן", uid: "u1", at: ago(400 - n), text, atts: [], reacts: [], mine: false, thread: "", replies: 0, ...o });
export const MS = {
  "spaces/A": [msg("spaces/A", "שלום לכולם"), msg("spaces/A", LONG.repeat(4)), msg("spaces/A", "תשובה שלי", { mine: true, reacts: [{ e: "👍", n: 3, me: true }] }), msg("spaces/A", "https://example.com/" + "a".repeat(180), { mine: true }), msg("spaces/A", "ראו https://good.example.com/page. וגם <https://lbl.example.com/x|שם הקישור>"), msg("spaces/A", "```\nconst x = 'code block with a very long line that should scroll and not break the bubble layout at all, ever';\n```"), msg("spaces/A", "עם שרשור", { thread: "spaces/A/threads/t1", replies: 2 }), msg("spaces/A", "הקבצים", { atts: [{ name: "קובץ עם שם ארוך במיוחד שלא אמור לשבור את העיצוב של הבועה בשום מצב.pdf", type: "application/pdf", ref: "a1", drive: "" }, { name: "b.zip", type: "application/zip", ref: "a2", drive: "" }, { name: "מסמך בדרייב", type: "", ref: "", drive: "DRIVEFILE12345" }] }), msg("spaces/A", "😀"), msg("spaces/A", "סוף", { mine: true })],
  "spaces/B": [msg("spaces/B", "הודעה בשיחה ב")],
  "spaces/C": [msg("spaces/C", "הודעה בשיחה ג")],
};
export const SP = [{ space: "spaces/A", title: "צוות פיתוח", dm: false, last: ago(1), unread: false, preview: "סוף" }, { space: "spaces/B", title: "משה לוי", dm: true, last: ago(5), unread: true, preview: "הודעה בשיחה ב" }, { space: "spaces/C", title: "מרחב עם שם ארוך במיוחד כדי לבדוק חיתוך של טקסט ברשימה", dm: false, last: ago(3000), unread: false, muted: true, preview: LONG }];
const MEM = [{ me: true, name: "ישראל", uid: "me", id: "users/me", role: "manager" }, { name: "דני כהן", uid: "u1", id: "users/u1", role: "member" }, { name: "Alexander Constantinopolous-Longname", uid: "u2", id: "users/u2", role: "member" }];
const H = (m) => Date.now() - m * 6e4;
const CL = [{ id: "h1", conv: "c1", from: "me", text: "תסביר לי מה זה טבלה", at: H(90), status: "done" }, { id: "h2", conv: "c1", from: "claude", re: "h1", at: H(80), text: "# כותרת\n\nפסקה עם **הדגשה** ו-`קוד`.\n\n| עמודה א | עמודה ב | עמודה ג | עמודה ד |\n|---|---|---|---|\n| ערך ארוך מאוד בתוך תא | 2 | 3 | 4 |\n\n```js\nconst a = 'a very long line of code that should scroll horizontally inside the code block and not the page';\n```\n\n- פריט\n- פריט\n\n[קובץ מ-Claude: דוח.pdf | 2 מגה | מזהה: abc1 | חלקים: 1]" }, { id: "h3", conv: "c2", from: "me", text: "[קלוד קוד · מאגר: SHMUEL-LAMED/chat]\nתקן תקלה", at: H(60), status: "done" }, { id: "h4", conv: "c2", from: "claude", at: H(50), text: "מוכן לפרסום", confirm: "לפרסם את השינוי?" }];
const GP = [{ id: "g1", conv: "k1", text: "שאלה ראשונה", reply: "תשובה ארוכה. ".repeat(30), status: "done", created_at: H(100) }, { id: "g2", conv: "k1", text: "ועוד", reply: "", status: "new", created_at: H(10) }];
export async function mk(opts = {}, path = "", o = {}) {
  const ctx = await browser.newContext({ locale: "he-IL", acceptDownloads: true, viewport: { width: 1280, height: 860 }, ...opts });
  if (o.token) await ctx.addInitScript(() => { try { sessionStorage.setItem("chat_token", "t"); } catch {} });
  if (o.ls) await ctx.addInitScript((x) => { for (const k in x) if (localStorage.getItem(k) == null) localStorage.setItem(k, x[k]); }, o.ls);
  const page = await ctx.newPage(); page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => ctl.errors.push(path + " " + e.message)); page.on("console", (m) => { if (m.type() === "error" && /Security Policy|Refused/.test(m.text())) ctl.errors.push(path + " " + m.text().slice(0, 200)); });
  page.on("dialog", (d) => d.accept());
  await page.route(/^https:/, async (route) => {
    const q = route.request(), u = new URL(q.url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (!u.hostname.endsWith("supabase.co")) return route.fulfill({ contentType: "text/html", body: "" });
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const op = u.pathname.split("/").pop(), sp = u.searchParams.get("space") || ""; const J = (o, status = 200) => route.fulfill({ status, headers: cors, json: o }).catch(() => {});
    let body = {}; try { body = JSON.parse(q.postData() || "{}"); } catch {}
    ctl.calls.push({ op, sp, body, q: u.search, m: q.method() });
    const d = ctl.delay[op + sp] || ctl.delay[op]; if (d) await new Promise((s) => setTimeout(s, d));
    if (ctl.fail[op]) return J({ error: "תקלה מדומה" }, ctl.fail[op]);
    if (op === "login") return J({ token: "t" }); if (op === "spaces") return J({ spaces: SP });
    if (op === "messages") return J({ messages: u.searchParams.has("before") ? [] : MS[sp] || [], old: [], more: false });
    if (op === "thread") return J({ messages: [MS["spaces/A"][6], msg("spaces/A", "תשובה בשרשור", { thread: "spaces/A/threads/t1" })] });
    if (op === "members") return J({ members: MEM });
    if (op === "people") return J({ people: [{ name: "דני כהן", email: "dani@example.com", id: "users/u1" }] });
    if (op === "file") return q.method() === "POST" ? J({ files: [] }) : J({ data: "", x: 1, start: 0, size: 0, total: ctl.size || 0, type: "application/pdf" });
    if (op === "claude_history") return J({ items: u.searchParams.has("line") ? CL.map((x) => ({ ...x, at: new Date(x.at).toISOString() })) : CL, live: true });
    if (op === "gpt_history") return J({ items: GP });
    if (op === "link") return J({ fail: "none" }); if (op === "summary") return J({ summary: LONG.repeat(3), text: LONG.repeat(3) });
    if (op === "send" && body.uploadAction === "start") return J({ session: "s", proof: "p" });
    if (op === "send" && body.uploadAction === "chunk") return J(body.offset + 4194304 >= body.size ? { attachment: { a: 1 }, proof: "q" } : { ok: true });
    return J({ ok: true, invites: [], people: [], icons: {}, rooms: [], spaces: [] });
  });
  await page.goto(url + path);
  if (o.login) { await page.fill("#pin", "1"); await page.click("#go"); await page.waitForSelector("#app:not(.hide)"); await page.waitForTimeout(400); }
  return page;
}
