// ה-CSP מתיר לכל סקריפט בדף רק לפי החתימה שלו. שינוי בלי עדכון החתימה משאיר דף ריק.
// בדיקה: node test/csp.mjs   עדכון החתימות: node test/csp.mjs --fix
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../index.html", import.meta.url), html = readFileSync(file, "utf8");
const want = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => { new Function(m[1]); return "'sha256-" + createHash("sha256").update(m[1]).digest("base64") + "'"; }).join(" ");
const cur = /script-src ([^;]*);/.exec(html)[1];
if (cur.split(" ").sort().join() === want.split(" ").sort().join()) console.log("ok - חתימות הסקריפטים ב-CSP מעודכנות");
else if (process.argv.includes("--fix")) { writeFileSync(file, html.replace(cur, () => want)); console.log("עודכן"); }
else { console.error("FAIL: חתימות הסקריפטים ב-CSP לא מעודכנות. להריץ: node test/csp.mjs --fix"); process.exit(1); }
