# chat

אתר הצ'אט: https://shmuel-lamed.github.io/chat/ (GitHub Pages מהשורש של `main`).
הועבר מהמאגר `shmuel-lamed.github.io` (תיקיית `chat`) עם ההיסטוריה.

- `index.html` – הצ'אט (Google Chat דרך קו המייל), `claude.html` – שיחה עם Claude, `gpt.html` – קישור ל-ChatGPT.
- `supabase/functions/chat-netfree/` – הגשר ב-Supabase (נטפרי חוסם workers.dev). עותק של הגרסה החיה (כולל browse, join, invites, decline). פעולה חדשה צריך להוסיף לרשימה `OPS`.
- השרת עצמו (`chatsite.js` והפעולות `claude_send`/`claude_history` ב-`entry.js`) נמצא במאגר [`Email-management-line`](https://github.com/SHMUEL-LAMED/Email-management-line), כי הוא רץ בתוך ה-Worker `yemot-mail`.

## תצוגה מקדימה

- קבצים: לחיצה על קובץ פותחת חלון תצוגה (תמונות, וידאו, שמע, PDF, Word, Excel, PowerPoint, CSV, טקסט ו-ZIP). הקבצים נקראים בדפדפן בלבד.
- קישורים: כרטיס מתחת להודעה, עם פרטים מפעולת `link` בגשר. YouTube, Vimeo, Loom, Spotify, Google Drive ו-Google Docs נפתחים בתוך האתר. שירות נוסף: `embedOf` ב-`index.html`, הכתובת ב-`frame-src` שב-CSP, ואם יש לו oEmbed גם `OEMBED` בגשר.

## סרטונים מדרייב

המסך "סרטונים מדרייב" בתפריט: מדביקים קישור, והסרטון מתנגן באותו נגן של סרטון מהצ'אט (`file?drive=<מזהה>` בשרת, דרך הגשר הקיים). הרשימה נשמרת בדפדפן (`chat_drive_videos`), עד ג'יגה לסרטון.

## בדיקות

- `node test/drive-videos.mjs` – בדיקת דפדפן למסך "סרטונים מדרייב" (דורש Playwright).
- `node test/fixes.mjs` – הפעולות העיקריות, תקלות שתוקנו ומידות מסך, מול שרת מדומה (`test/mock.mjs`, דורש Playwright). אפשר להריץ חלק אחד: `chat`, `flows`, `claude` או `layout`.
- `node test/csp.mjs` – חתימות הסקריפטים ב-CSP. אחרי כל שינוי בסקריפט: `node test/csp.mjs --fix`, אחרת הדף נשאר ריק.
- `node test/sim-link.mjs` – פעולת `link` בגשר, עם רשת מדומה.
- `node test/preview.mjs` – בדיקת דפדפן (דורש Playwright).
