# Xiān Gāo Bǎi Wèi Chúfáng (仙高百味厨房)

**גרסה 1.0.0** — אפליקציית הזמנות מסעדה (לקוח + מנהל), React + Vite, API ב-Express, PostgreSQL.

## מה כלול במערכת

- **הרשמה / התחברות** — כתובת בפורמט אחיד: `רחוב, עיר` (כמו שדות עיר + רחוב בטופס).
- **הזמנת אוכל** — משלוח או איסוף, קטגוריות מנות, הזמנה (סל מנות), קופונים, נקודות נאמנות, תשלום (מספר כרטיס, תוקף MM/YY, CVV) עם אימות מינימלי בקוח ובשרת.
- **הזמנת שולחן** — בחירת תאריך וסלוטים.
- **מועדון לקוחות** — בקשה להצטרפות ואישור/דחייה אצל מנהל.
- **מסך מנהל** — ניהול מנות ומשתמשים, אישור בקשות מועדון, **איפוס נתונים** (מוחק נתונים שהוזנו במערכת ומחזיר את התפריט והחשבונות להגדרות ההתחלה — חשבונות לקוח ומנהל להדגמה נשמרים).

## ארכיטקטורה (Docker)

```text
Browser (localhost:3000)
        |
        v
app container (Express)
  - API תחת /api/*
  - קבצי static מ־client/dist
  - SPA fallback ל־index.html
        |
        v
db container (PostgreSQL)
```

## רשת ופורטים

| סביבה | אפליקציה | API / DB |
|--------|-----------|----------|
| Docker Compose | `http://localhost:3000` | DB: `db:5432` מתוך `app` |
| פיתוח מקומי | Vite: `http://localhost:5173` | API: `http://localhost:3000` (proxy ל־`/api`) |
| כלי DB על המחשב | — | Postgres: `localhost:5432` |

## משתני סביבה

קובץ דוגמה: `.env.example`

| משתנה | תיאור |
|--------|--------|
| `DATABASE_URL` | חיבור PostgreSQL — בדוקר (`host=db`) / מקומי (`host=localhost`) |
| `PORT` | פורט השרת (ברירת מחדל 3000) |
| `JWT_SECRET` | חתימת JWT — **בפרודקשן חובה ערך סודי וייחודי** |
| `DELIVERY_FEE` | דמי משלוח בשקלים (ברירת מחדל 18) |
| `SEED_ON_START` | `true` — בעליית השרת נטענים אוטומטית משתמשי דמו ותפריט ברירת המחדל של המסעדה |
| `VITE_API_URL` | בבניית הלקוח: בסיס ל־API (בדוקר מקובע ל־`/api` כשהכל מאותו מקור) |

## Bootstrap של מסד הנתונים

בעליית השרת:

1. `migrate()` — יצירת טבלאות ועדכוני סכימה.
2. אם `SEED_ON_START=true` — נטענים משתמשי דמו ומנות ברירת המחדל של המסעדה.

בדיקות:

- `GET /api/health` — `{ "message": "ok" }`
- `GET /api/bootstrap` — ספירות משתמשים/מנות

שגיאות API בפורמט אחיד: `{ "message": "..." }`.

## הרצה עם Docker

```bash
docker compose up --build
```

פתיחת `http://localhost:3000` — אפליקציה מלאה.

## פיתוח ללא Docker (API + Vite)

1. התקנת תלויות:

```bash
npm run install:all
```

2. הרמת Postgres (אופציונלי, למשל DB בלבד בדוקר):

```bash
docker compose up db -d
```

3. העתק `.env.example` ל־`.env` וודא ש־`DATABASE_URL` עם `localhost`.

4. הרצה:

```bash
npm run dev
```

## בנייה והרצת פרודקשן (מקומי)

```bash
npm run install:all
npm run build
npm start
```

השרת מגיש את `client/dist` רק אחרי `npm run build`.

## פקודות שימושיות

| פקודה | משמעות |
|--------|--------|
| `docker compose up --build` | הרמת המערכת המלאה |
| `docker compose up db -d` | רק מסד נתונים |
| `docker compose logs -f app` | לוגים של האפליקציה |
| `npm run db:reset:seed` | איפוס מלא של מסד הנתונים והחזרת נתוני ההתחלה (משתמשי דמו + תפריט) |
| `npm run db:reset:empty` | איפוס טבלאות בלי למלא מחדש נתוני התחלה |

## משתמשי בדיקה

| אימייל | סיסמה | הערה |
|--------|--------|------|
| `customer@gmail.com` | `customer123` | לקוח |
| `admin@gmail.com` | `admin123` | מנהל |

כתובות ברירת המחדל של משתמשי ההדגמה: `זליג 15, תל אביב` / `אלוף דוד 203, רמת גן`.

## Troubleshooting

- **DB לא עולה** — `docker compose logs -f db`; וידוא שפורט `5432` פנוי.
- **connection refused** — `docker compose ps`; לוגים של `app`.
- **DATABASE_URL** — בקונטיינר `app` ה־host חייב להיות `db`, במחשב המקומי `localhost`.
