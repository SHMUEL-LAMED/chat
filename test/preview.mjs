// בדיקת דפדפן: תצוגה מקדימה לקבצים ולקישורים, מול שרת מדומה. דורש Playwright עם Chromium.
// הרצה: node test/preview.mjs [תיקייה לצילומי מסך]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { deflateRawSync, deflateSync, crc32 } from "node:zlib";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2] || "", root = new URL("../", import.meta.url);
let fails = 0; const ok = (c, m, x) => { console.log(c ? "ok -" : "FAIL:", m, c || x === undefined ? "" : JSON.stringify(x)); if (!c) fails++; };

// ---- קבצים לדוגמה
const B = (s) => Buffer.from(s);
function zip(files) {
  const loc = [], cen = []; let at = 0;
  for (const [n, d] of Object.entries(files)) {
    const nm = B(n), raw = B(d), z = deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(at, 42);
    loc.push(h, nm, z); cen.push(c, nm); at += 30 + nm.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22), n = Object.keys(files).length; e.writeUInt32LE(0x06054b50); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...loc, cd, e]);
}
function png(w, h, rgb) {
  const ch = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([B(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) raw[y * (1 + w * 3) + 1 + x * 3 + k] = rgb[k] * (0.5 + x / w / 2);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch("IHDR", hd), ch("IDAT", deflateSync(raw)), ch("IEND", Buffer.alloc(0))]);
}
function pdf() {
  const st = "BT /F1 32 Tf 60 700 Td (Preview works) Tj ET", o = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${st.length}>>stream\n${st}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let s = "%PDF-1.4\n"; const at = o.map((x, i) => { const p = s.length; s += `${i + 1} 0 obj${x}endobj\n`; return p; }), xr = s.length;
  return B(s + `xref\n0 6\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`);
}
const W = 'xmlns:w="w" xmlns:r="r" xmlns:a="a" xmlns:p="p"', rels = (o) => `<Relationships xmlns="x">${Object.entries(o).map(([k, v]) => `<Relationship Id="${k}" Target="${v}"/>`).join("")}</Relationships>`;
const FILES = {
  pic: ["נוף.png", "image/png", png(1600, 900, [40, 160, 140])],
  pdf: ["דוח שנתי.pdf", "application/pdf", pdf()],
  docx: ["מכתב.docx", "", zip({ "word/document.xml": `<w:document ${W}><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>כותרת המסמך</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">טקסט </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>מודגש</w:t></w:r><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t> רגיל &lt;img src=x onerror=alert(1)&gt;</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>תא</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>` })],
  xlsx: ["תקציב.xlsx", "", zip({ "xl/workbook.xml": `<workbook ${W}><sheets><sheet name="ינואר" r:id="r1"/><sheet name="פברואר" r:id="r2"/><sheet name="סודי" state="hidden" r:id="r1"/></sheets></workbook>`, "xl/_rels/workbook.xml.rels": rels({ r1: "worksheets/s1.xml", r2: "/xl/worksheets/s2.xml" }), "xl/sharedStrings.xml": "<sst><si><t>הכנסות</t></si></sst>", "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="9"/></cellXfs></styleSheet>', "xl/worksheets/s1.xml": '<worksheet><sheetViews><sheetView rightToLeft="1"/></sheetViews><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>0.30000000000000004</v></c></row><row r="3"><c r="A3" s="1"><v>45292</v></c><c r="B3" s="2"><v>0.25</v></c></row></sheetData></worksheet>', "xl/worksheets/s2.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>גיליון שני</t></is></c></row></sheetData></worksheet>' })],
  pptx: ["מצגת.pptx", "", zip({ "ppt/presentation.xml": `<p:presentation ${W}><p:sldIdLst><p:sldId id="1" r:id="b"/><p:sldId id="2" r:id="a"/></p:sldIdLst></p:presentation>`, "ppt/_rels/presentation.xml.rels": rels({ a: "slides/slide1.xml", b: "slides/slide2.xml" }), "ppt/slides/slide1.xml": `<p:sld ${W}><a:p><a:r><a:t>שנייה</a:t></a:r></a:p></p:sld>`, "ppt/slides/slide2.xml": `<p:sld ${W}><a:p><a:r><a:t>ראשונה</a:t></a:r></a:p></p:sld>` })],
  csv: ["רשימה.csv", "text/csv", B('שם,סכום\r\n"כהן, משה",12\r\n')],
  html: ["page.html", "text/html", B("<script>window.top.hacked=1</script><b>x</b>")],
  heb: ["ישן.txt", "text/plain", Buffer.from([0xf9, 0xec, 0xe5, 0xed])],
  zip: ["ארכיון.zip", "application/zip", zip({ "תיקייה/א.txt": "שלום" })],
  bad: ["שבור.docx", "", B("not a zip")],
  exe: ["setup.exe", "application/x-msdownload", B("MZ")],
  anon: ["3f2a-uuid", "application/octet-stream", pdf()],
};
const LINKS = {
  "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s": { title: "סרטון לדוגמה", by: "הערוץ", site: "YouTube", thumb: 1 },
  "https://drive.google.com/file/d/1abcdefghijklmnop/view?usp=sharing": { fail: "private" },
  "https://news.example.com/story": { title: "כתבה מעניינת", desc: "תקציר הכתבה <b>כאן</b>", site: "חדשות", thumb: 1 },
  "https://nothing.example.com/": { fail: "none" }, "https://youtu.be/aaaaaaaaaaa": { fail: "missing" },
};
const mask = (b) => Buffer.from(b.map((x, k) => x ^ ((k * 13 + 91) & 255))).toString("base64");
const ago = (m) => new Date(Date.now() - m * 6e4).toISOString();
let n = 100; const msg = (text, atts = [], o = {}) => ({ id: "spaces/A/messages/" + n, who: "דני", uid: "u", at: ago(n--), text, atts, reacts: [], mine: false, thread: "", replies: 0, ...o });
const att = (k) => ({ name: FILES[k][0], type: FILES[k][1], ref: k, drive: "" });
const messages = [...Object.keys(FILES).map((k) => msg("", [att(k)])), msg("", [{ name: "מסמך משותף", type: "", ref: "", drive: "DRIVEFILE12345" }]),
  msg("סרטון https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s", [], { mine: true }), msg("קובץ https://drive.google.com/file/d/1abcdefghijklmnop/view?usp=sharing"), msg("https://news.example.com/story וגם https://nothing.example.com/"),
  msg("https://youtu.be/aaaaaaaaaaa"), msg("https://flaky.example.com/x"), msg("https://bank.example.com/reset?token=abc")];

const srv = createServer(async (q, r) => { try { const p = new URL(q.url, "http://x").pathname; const d = await readFile(new URL("." + (p === "/" ? "/index.html" : p), root)); r.setHeader("content-type", p.endsWith(".html") || p === "/" ? "text/html" : "text/plain"); r.end(d); } catch { r.statusCode = 404; r.end(); } }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({ channel: "chromium" });
const asked = [], embeds = [], errors = []; let flaky = 0, oldBridge = false, dropFile = "";
async function open(opts) {
  const page = await (await browser.newContext({ locale: "he-IL", acceptDownloads: true, ...opts })).newPage();
  page.setDefaultTimeout(6000); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:/, async (route) => {
    const q = route.request(), u = new URL(q.url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (!u.hostname.endsWith("supabase.co")) { if (q.resourceType() === "document") embeds.push([q.url(), await q.headerValue("referer")]); return route.fulfill({ contentType: "text/html", body: "<body style='margin:0;background:#234'>" }); }
    const op = u.pathname.split("/").pop(), J = (o, status = 200) => route.fulfill({ status, headers: cors, json: o });
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (op === "login") return J({ token: "t" });
    if (op === "spaces") return J({ spaces: [{ space: "spaces/A", title: "צוות", dm: false, last: ago(1), unread: false, preview: "" }] });
    if (op === "messages") return J({ messages, old: [], more: false });
    if (op === "members") return J({ members: [] });
    if (op === "file" && q.method() === "POST") return J({ files: [] });
    if (op === "file") { const k = u.searchParams.get("ref"); if (k === dropFile) return J({ error: "x" }, 400); const f = FILES[k]; await new Promise((s) => setTimeout(s, 60)); return J({ data: mask(f[2]), x: 1, start: 0, size: f[2].length, total: f[2].length, type: f[1] || "application/octet-stream" }); }
    if (op === "link") {
      const t = JSON.parse(q.postData()).u; asked.push(t); if (oldBridge) return J({ error: "לא נמצא" }, 404);
      if (t.includes("flaky") && !flaky++) return J({ fail: "net" });
      const l = LINKS[t] || { title: "חזר לפעול", site: "x" }; return J({ ...l, thumb: l.thumb ? { data: mask(png(480, 360, [180, 60, 60])), type: "image/png", x: 1 } : null });
    }
    return J({ invites: [], people: [], icons: {} });
  });
  await page.goto(url + "#spaces/A"); await page.fill("#pin", "1"); await page.click("#go"); await page.waitForSelector(".row .file"); return page;
}
const page = await open({ viewport: { width: 1280, height: 860 } });
const shot = async (name, p = page) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${name}.png` }); } };
const body = page.locator("#vbody"), nm = () => page.textContent("#vname");
const file = (k) => page.locator(".row .file", { hasText: FILES[k][0] }).first();
const close = () => page.keyboard.press("Escape");

// ---- קישורים
const card = (h) => page.locator(`.lcard[href*="${h}"]`);
await card("dQw4w9WgXcQ").locator("canvas").waitFor(); await page.waitForTimeout(400);
ok(/סרטון לדוגמה/.test(await card("dQw4w9WgXcQ").textContent()) && /הערוץ/.test(await card("dQw4w9WgXcQ").textContent()), "כרטיס YouTube: שם, ערוץ ותמונה");
ok(/נדרשת הרשאה/.test(await card("1abcdef").textContent()), "קובץ Drive פרטי מסומן");
ok((await card("story").textContent()).includes("<b>כאן</b>"), "כרטיס אתר: התיאור מוצג כטקסט ולא כ-HTML");
ok(await card("nothing").count() === 0 || !(await card("nothing").isVisible()), "אתר בלי מידע: אין כרטיס, והקישור נשאר בטקסט");
ok(/לא נמצא/.test(await card("aaaaaaaaaaa").textContent()), "סרטון שנמחק מסומן");
ok(!asked.some((x) => x.includes("reset")), "קישור איפוס חד-פעמי לא נשלח לבדיקה");
await page.click(".lagain"); await page.waitForFunction(() => /חזר לפעול/.test(document.querySelector('.lcard[href*="flaky"]').textContent)); ok(true, "ניסיון חוזר אחרי תקלת רשת");
ok(new Set(asked).size === asked.length - 1, "כל קישור נבדק פעם אחת", asked);
await shot("links");
await card("dQw4w9WgXcQ").click(); await page.waitForTimeout(300);
ok(embeds.at(-1)?.[0].startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=65"), "הסרטון נפתח בתוך האתר, מהזמן שבקישור", embeds.at(-1));
ok(embeds.at(-1)?.[1] === url, "שם האתר נשלח ל-YouTube (בלעדיו הנגן מחזיר שגיאה 153), בלי מזהה השיחה", embeds.at(-1));
ok(await page.getAttribute("#vext", "href") === "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s", "קישור לפתיחה ב-YouTube"); await shot("youtube");
await close(); ok(await page.evaluate(() => document.activeElement.classList.contains("lcard") && !document.querySelector("#vbody iframe")), "Esc סוגר, עוצר את הנגן ומחזיר פוקוס");
const emb = await page.evaluate(() => ["https://youtu.be/dQw4w9WgXcQ?t=90", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/playlist?list=PL1234567890abc", "https://www.youtube.com/@chan", "https://vimeo.com/76979871/abcdef12", "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184", "https://open.spotify.com/intl-he/track/4uLU6hMCjMI75M1A2tKUQC", "https://drive.google.com/open?id=1abcdefghijkl", "https://drive.google.com/drive/u/0/folders/1abcdefghijkl", "https://docs.google.com/spreadsheets/d/1abcdefghijkl/edit#gid=0", "https://docs.google.com/document/d/e/2PACX-abcdefgh/pub", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "javascript:alert(1)"].map((u) => { const e = embedOf(u); return e && e.src; }));
ok(JSON.stringify(emb) === JSON.stringify(["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=90", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0", "https://www.youtube-nocookie.com/embed/videoseries?list=PL1234567890abc", null, "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=abcdef12", "https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184", "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC", "https://drive.google.com/file/d/1abcdefghijkl/preview", "https://drive.google.com/embeddedfolderview?id=1abcdefghijkl#list", "https://docs.google.com/spreadsheets/d/1abcdefghijkl/preview", "https://docs.google.com/document/d/e/2PACX-abcdefgh/pub?embedded=true", null, null]), "זיהוי כתובות של שירותים", emb);

// ---- קבצים
await page.locator(".pic").first().click(); await body.locator("canvas").waitFor(); ok(await page.locator("#vzoom").isVisible(), "תמונה, עם כפתור הגדלה"); await shot("image");
await page.click("#vzoom"); ok(await body.evaluate((b) => b.scrollWidth > b.clientWidth), "הגדלה לגודל מלא"); await page.click("#vzoom");
await page.keyboard.press("ArrowLeft"); ok(await nm() === FILES.pdf[0], "חץ שמאלה עובר לקובץ הבא", await nm());
await body.locator("iframe").waitFor(); ok((await body.locator("iframe").getAttribute("src")).startsWith("blob:"), "PDF נפתח במציג של הדפדפן"); await page.waitForTimeout(1200); await shot("pdf");
ok(page.frames().some((f) => /^chrome-extension:|^blob:/.test(f.url())), "ה-PDF נטען ולא נחסם ב-CSP", page.frames().map((f) => f.url()));
await page.click("#vnext"); await body.locator(".vdoc").waitFor();
ok(await body.locator("h2").textContent() === "כותרת המסמך" && await body.locator(".vdoc>p b").count() === 1 && await body.locator("td").textContent() === "תא" && await body.locator("img").count() === 0, "Word: כותרת, הדגשה, טבלה, בלי HTML מהמסמך"); await shot("docx");
await page.click("#vnext"); await body.locator("table").waitFor(); const xl = await body.locator("tr").allTextContents();
ok(xl[1] === "1הכנסות0.3" && xl[3] === "301/01/202425%", "Excel: טקסט, תאריך, אחוז ומספר", xl); ok(await body.locator(".vtabs button").count() === 2, "גיליון מוסתר לא מוצג"); await shot("xlsx");
await body.locator(".vtabs button").nth(1).click(); await body.getByText("גיליון שני").waitFor(); ok(true, "מעבר בין גיליונות");
await page.click("#vnext"); await body.locator("section").first().waitFor(); ok((await body.locator("h3").allTextContents()).join() === "ראשונה,שנייה", "PowerPoint: שקופיות לפי הסדר במצגת");
await page.click("#vnext"); await body.locator("table").waitFor(); ok((await body.locator("td").allTextContents()).join("|") === "כהן, משה|12", "CSV עם פסיק בתוך מירכאות");
await page.click("#vnext"); await body.locator("pre").waitFor(); ok((await body.textContent()).includes("<script>") && !(await page.evaluate(() => window.hacked)), "HTML מוצג כטקסט ולא רץ");
await page.click("#vnext"); await body.locator("pre").waitFor(); ok(await body.textContent() === "שלום", "טקסט בקידוד עברית ישן");
await page.click("#vnext"); await body.locator("table").waitFor(); ok(/תיקייה\/א\.txt/.test(await body.textContent()), "ZIP: רשימת הקבצים");
await page.click("#vnext"); await body.locator(".vmsg .btn").waitFor(); ok(/אי אפשר להציג/.test(await body.textContent()), "קובץ פגום: הודעה וכפתור הורדה");
await page.click("#vnext"); await body.locator(".vmsg .btn").waitFor(); ok(/אין תצוגה מקדימה/.test(await body.textContent()), "סוג שלא נתמך: הודעה וכפתור הורדה"); await shot("unsupported");
const [dl] = await Promise.all([page.waitForEvent("download"), body.locator(".vmsg .btn").click()]); ok(dl.suggestedFilename() === "setup.exe", "הורדה מתוך התצוגה");
await page.click("#vnext"); await body.locator("iframe").waitFor(); ok(true, "קובץ בלי סוג מזוהה לפי התוכן (PDF)");
await page.click("#vnext"); await page.waitForTimeout(200); ok(embeds.at(-1)[0] === "https://drive.google.com/file/d/DRIVEFILE12345/preview", "קובץ Drive מצורף"); ok(!(await page.locator("#vnext").isVisible()), "בסוף הרשימה אין כפתור הבא");
await page.keyboard.press("KeyH"); ok(await page.locator("#viewer").isVisible() && await page.locator("#conv").isVisible(), "קיצורי מקלדת לא פועלים מאחורי החלון");
for (let i = 0; i < 6; i++) await page.keyboard.press("Tab"); ok(await page.evaluate(() => !!document.activeElement.closest("#viewer")), "Tab נשאר בתוך החלון"); await close();
dropFile = "csv"; await page.evaluate(() => st.blobs.clear()); await file("csv").click(); await body.locator(".btn").waitFor(); ok(/לא נטען/.test(await body.textContent()), "תקלת הורדה: ניסיון חוזר");
dropFile = ""; await body.locator(".btn").click(); await body.locator("table").waitFor(); ok(true, "וניסיון חוזר מצליח"); await close();
await page.locator('#conv input[type="file"]').first().setInputFiles({ name: "לפני.txt", mimeType: "text/plain", buffer: B("טיוטה") }); await page.locator(".fcn").first().click(); await body.locator("pre").waitFor(); ok(await body.textContent() === "טיוטה", "תצוגה לפני שליחה"); await close();
await page.click("#filesbtn"); await page.locator("#infob button.fn", { hasText: "תקציב" }).click(); await body.locator("table").waitFor(); ok(true, "פתיחה מחלונית הקבצים"); await close(); await page.click("#pclose");
await page.click("#setbtn"); await page.getByRole("switch", { name: /תצוגה מקדימה לקישורים/ }).click(); ok(await page.locator(".lcard").count() === 0, "אפשר לכבות את כרטיסי הקישורים בהגדרות"); await page.getByRole("switch", { name: /תצוגה מקדימה לקישורים/ }).click(); await close();

// ---- טלפון, מצב כהה, וגשר ישן בלי הפעולה החדשה
oldBridge = true;
const mob = await open({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, colorScheme: "dark" }); await mob.waitForTimeout(600);
ok(/לחיצה לצפייה ב-YouTube/.test(await mob.locator('.lcard[href*="dQw4"]').textContent()), "גשר ישן: כרטיס YouTube עובד גם בלי פרטים");
ok(!(await mob.locator('.lcard[href*="story"]').isVisible()), "גשר ישן: אין כרטיסים ריקים"); await shot("mobile-links", mob);
await mob.locator(".row .file", { hasText: "תקציב" }).click(); await mob.locator("#vbody table").waitFor(); await shot("mobile-xlsx", mob);
ok(await mob.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("#vx").getBoundingClientRect().left >= 0 && document.querySelector(".vw").offsetWidth === innerWidth), "טלפון: החלון במסך מלא בלי גלישה");
ok(!errors.length, "אין שגיאות סקריפט או CSP", errors);
await browser.close(); srv.close(); console.log(fails ? fails + " בדיקות נכשלו" : "הכול תקין"); process.exit(fails ? 1 : 0);
