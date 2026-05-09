import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import path from "path";
import { fileURLToPath } from "url";
import { pool, query } from "./db.js";
import { migrate, resetRuntimeData, seedDb } from "./dbSetup.js";

dotenv.config();
const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "local-dev-secret";
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 18);
const CLUB_DISCOUNT_PERCENT = 0.1;
const POINTS_PER_NIS = 10;
const PICKUP_HOURS = 1;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, "../../client/dist");

const coupons = {
  "15SHEKEL": { type: "fixed", value: 15 },
  "10PERCENT": { type: "percent", value: 10 },
};

const tableSlots = [
  ["12:00", "13:30"], ["13:30", "15:00"], ["15:00", "16:30"], ["16:30", "18:00"],
  ["18:00", "19:30"], ["19:30", "21:00"], ["21:00", "22:30"], ["22:30", "24:00"]
];

function fail(res, code, message) {
  return res.status(code).json({ message });
}

function auth(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) return fail(res, 401, "נדרשת התחברות");
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return fail(res, 401, "טוקן לא תקף");
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== "admin") return fail(res, 403, "גישה למנהל בלבד");
  next();
}

function rolesAllowed(roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return fail(res, 403, "אין לך הרשאה לפעולה זו");
    next();
  };
}

const adminPanelOnly = rolesAllowed(["admin", "restaurant_manager"]);
const reservationManagementOnly = rolesAllowed(["admin", "hostess"]);

app.get("/api/health", (_req, res) => res.json({ message: "ok" }));
app.get("/api/bootstrap", async (_req, res) => {
  const usersCount = await query("SELECT COUNT(*)::int AS count FROM users");
  const dishesCount = await query("SELECT COUNT(*)::int AS count FROM dishes");
  res.json({
    message: "bootstrap ready",
    users: usersCount.rows[0].count,
    dishes: dishesCount.rows[0].count,
  });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, address } = req.body;
  if (!name || !email || !password || !address) return fail(res, 400, "כל השדות חובה");
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const result = await query(
      `INSERT INTO users (name, email, password_hash, address, role, is_club_member, loyalty_points)
       VALUES ($1,$2,$3,$4,'customer',FALSE,0)
       RETURNING id,name,email,address,role,is_club_member,loyalty_points`,
      [name, email.toLowerCase(), passwordHash, address]
    );
    const user = result.rows[0];
    const token = jwt.sign(user, JWT_SECRET);
    res.status(201).json({ user, token });
  } catch {
    return fail(res, 409, "האימייל כבר קיים במערכת");
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return fail(res, 400, "יש להזין אימייל וסיסמה");
  const result = await query("SELECT * FROM users WHERE email=$1", [email.toLowerCase()]);
  const user = result.rows[0];
  if (!user) return fail(res, 401, "פרטי התחברות שגויים");
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return fail(res, 401, "פרטי התחברות שגויים");
  const payload = {
    id: user.id, name: user.name, email: user.email, address: user.address,
    role: user.role, is_club_member: user.is_club_member, loyalty_points: Number(user.loyalty_points || 0),
  };
  res.json({ user: payload, token: jwt.sign(payload, JWT_SECRET) });
});

app.get("/api/me", auth, async (req, res) => {
  const result = await query(
    "SELECT id,name,email,address,role,is_club_member,loyalty_points FROM users WHERE id=$1",
    [req.user.id]
  );
  res.json(result.rows[0]);
});

app.put("/api/me", auth, async (req, res) => {
  const { name, address } = req.body;
  if (!name || !address) return fail(res, 400, "שם וכתובת הם חובה");
  const result = await query(
    "UPDATE users SET name=$1,address=$2 WHERE id=$3 RETURNING id,name,email,address,role,is_club_member,loyalty_points",
    [name, address, req.user.id]
  );
  res.json(result.rows[0]);
});

app.get("/api/dishes", auth, async (_req, res) => {
  const dishes = await query("SELECT * FROM dishes ORDER BY id");
  res.json(dishes.rows);
});

app.post("/api/orders", auth, async (req, res) => {
  const { items, order_type, coupon_code, payment_card, payment_card_number, payment_expiry, payment_cvv, use_points } = req.body;
  if (!Array.isArray(items) || !items.length) return fail(res, 400, "ההזמנה ריקה");
  if (!["pickup", "delivery"].includes(order_type)) return fail(res, 400, "סוג הזמנה לא תקף");

  const cardDigits = String(payment_card_number ?? payment_card ?? "").replace(/\D/g, "");
  if (cardDigits.length !== 16) return fail(res, 400, "מספר כרטיס חייב להכיל בדיוק 16 ספרות");

  const cvvDigits = String(payment_cvv ?? "").replace(/\D/g, "");
  if (cvvDigits.length !== 3) return fail(res, 400, "CVV חייב להכיל בדיוק 3 ספרות");

  const expStr = String(payment_expiry ?? "").trim();
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expStr)) {
    return fail(res, 400, "תוקף חייב להיות בפורמט MM/YY");
  }

  const paymentLast4 = cardDigits.length >= 4 ? cardDigits.slice(-4) : cardDigits;

  const userRes = await query("SELECT * FROM users WHERE id=$1", [req.user.id]);
  const user = userRes.rows[0];

  let subtotal = 0;
  const resolved = [];
  for (const item of items) {
    const dish = (await query("SELECT * FROM dishes WHERE id=$1", [item.dish_id])).rows[0];
    if (!dish) return fail(res, 400, "מנה לא נמצאה");
    const qty = Number(item.quantity || 1);
    const unit = Number(dish.price);
    subtotal += unit * qty;
    resolved.push({ dish, qty });
  }

  const deliveryFee = order_type === "delivery" && !user.is_club_member ? DELIVERY_FEE : 0;
  const clubDiscount = user.is_club_member ? subtotal * CLUB_DISCOUNT_PERCENT : 0;
  let couponDiscount = 0;
  if (coupon_code) {
    const coupon = coupons[coupon_code.trim().toUpperCase()];
    if (!coupon) return fail(res, 400, "קופון לא תקף");
    couponDiscount = coupon.type === "fixed" ? coupon.value : (subtotal * coupon.value) / 100;
  }
  const beforePoints = Math.max(0, subtotal + deliveryFee - clubDiscount - couponDiscount);
  const availablePoints = Number(user.loyalty_points || 0);
  const maxPointsRedeemable = beforePoints * POINTS_PER_NIS;
  const pointsUsed = use_points ? Math.min(availablePoints, maxPointsRedeemable) : 0;
  const pointsDiscount = pointsUsed / POINTS_PER_NIS;
  const final = Math.max(0, beforePoints - pointsDiscount);
  const pointsEarned = Number(final.toFixed(2));
  const pickupTime =
    order_type === "pickup" ? new Date(Date.now() + PICKUP_HOURS * 3600000).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" }) : null;

  const orderResult = await query(
    `INSERT INTO food_orders (user_id,order_type,coupon_code,subtotal,delivery_fee,club_discount,coupon_discount,points_used,points_earned,final_price,pickup_time,payment_last4)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [req.user.id, order_type, coupon_code || null, subtotal, deliveryFee, clubDiscount, couponDiscount, pointsUsed, pointsEarned, final, pickupTime, paymentLast4]
  );
  const order = orderResult.rows[0];
  await query(
    "UPDATE users SET loyalty_points = GREATEST(0, loyalty_points - $1) + $2 WHERE id=$3",
    [pointsUsed, pointsEarned, req.user.id]
  );

  for (const row of resolved) {
    await query(
      `INSERT INTO food_order_items (food_order_id,dish_id,dish_name,base_price,quantity)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [order.id, row.dish.id, row.dish.name, row.dish.price, row.qty]
    );
  }

  const response = {
    ...order,
    message: "ההזמנה נקלטה בהצלחה",
    points_used: pointsUsed,
    points_earned: pointsEarned,
    points_balance: Number((availablePoints - pointsUsed + pointsEarned).toFixed(2)),
  };
  res.status(201).json(response);
});

app.get("/api/orders/history", auth, async (req, res) => {
  const orders = await query("SELECT * FROM food_orders WHERE user_id=$1 ORDER BY created_at DESC", [req.user.id]);
  if (!orders.rows.length) return res.json([]);
  const items = await query("SELECT * FROM food_order_items WHERE food_order_id = ANY($1::int[])", [orders.rows.map((o) => o.id)]);
  const grouped = {};
  for (const row of items.rows) {
    if (!grouped[row.food_order_id]) grouped[row.food_order_id] = [];
    grouped[row.food_order_id].push(row);
  }
  res.json(
    orders.rows.map((order) => ({
      ...order,
      items: grouped[order.id] || [],
    }))
  );
});

app.get("/api/reservations/slots", auth, async (_req, res) => {
  const selectedDate = _req.query.date;
  if (!selectedDate) return fail(res, 400, "יש לבחור תאריך");
  const taken = await query(
    `SELECT slot_start,slot_end FROM table_reservations WHERE reservation_date=$1
     UNION ALL
     SELECT slot_start,slot_end FROM hostess_reservations WHERE reservation_date=$1`,
    [selectedDate]
  );
  const keySet = new Set(taken.rows.map((r) => `${r.slot_start}-${r.slot_end}`));
  res.json(tableSlots.map(([slot_start, slot_end]) => ({ slot_start, slot_end, is_taken: keySet.has(`${slot_start}-${slot_end}`) })));
});

app.get("/api/reservations/me", auth, async (req, res) => {
  const result = await query("SELECT * FROM table_reservations WHERE user_id=$1", [req.user.id]);
  res.json(result.rows[0] || null);
});

app.post("/api/reservations", auth, async (req, res) => {
  const { slot_start, slot_end, reservation_date } = req.body;
  if (!reservation_date) return fail(res, 400, "יש לבחור תאריך");
  const today = new Date().toISOString().slice(0, 10);
  if (reservation_date < today) return fail(res, 400, "ניתן לבחור תאריך עתידי בלבד");
  const exists = await query("SELECT * FROM table_reservations WHERE user_id=$1", [req.user.id]);
  if (exists.rows[0]) return fail(res, 400, "כבר קיימת הזמנת שולחן פעילה");
  const taken = await query(
    `SELECT id FROM table_reservations WHERE slot_start=$1 AND slot_end=$2 AND reservation_date=$3
     UNION ALL
     SELECT id FROM hostess_reservations WHERE slot_start=$1 AND slot_end=$2 AND reservation_date=$3`,
    [slot_start, slot_end, reservation_date]
  );
  if (taken.rows[0]) return fail(res, 400, "הסלוט כבר תפוס");
  const valid = tableSlots.some((s) => s[0] === slot_start && s[1] === slot_end);
  if (!valid) return fail(res, 400, "סלוט לא חוקי");
  const result = await query(
    "INSERT INTO table_reservations (user_id,slot_start,slot_end,reservation_date) VALUES ($1,$2,$3,$4) RETURNING *",
    [req.user.id, slot_start, slot_end, reservation_date]
  );
  res.status(201).json(result.rows[0]);
});

app.delete("/api/reservations/me", auth, async (req, res) => {
  await query("DELETE FROM table_reservations WHERE user_id=$1", [req.user.id]);
  res.json({ message: "ההזמנה בוטלה" });
});

app.get("/api/hostess/orders", auth, reservationManagementOnly, async (_req, res) => {
  const orders = await query(
    `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.address AS customer_address
     FROM food_orders o
     JOIN users u ON u.id = o.user_id
     ORDER BY o.created_at DESC`
  );
  if (!orders.rows.length) return res.json([]);
  const items = await query("SELECT * FROM food_order_items WHERE food_order_id = ANY($1::int[])", [orders.rows.map((o) => o.id)]);
  const grouped = {};
  for (const row of items.rows) {
    if (!grouped[row.food_order_id]) grouped[row.food_order_id] = [];
    grouped[row.food_order_id].push(row);
  }
  res.json(
    orders.rows.map((order) => ({
      ...order,
      items: grouped[order.id] || [],
    }))
  );
});

app.get("/api/hostess/reservations", auth, reservationManagementOnly, async (_req, res) => {
  const userReservations = await query(
    `SELECT r.id, r.reservation_date, r.slot_start, r.slot_end, u.name, u.email, u.address
     FROM table_reservations r
     JOIN users u ON u.id = r.user_id
     ORDER BY r.reservation_date, r.slot_start`
  );
  const hostessReservations = await query(
    `SELECT r.id, r.reservation_date, r.slot_start, r.slot_end, r.guest_name, r.guest_phone, h.name AS created_by_name
     FROM hostess_reservations r
     JOIN users h ON h.id = r.created_by
     ORDER BY r.reservation_date, r.slot_start`
  );
  res.json({
    user_reservations: userReservations.rows,
    hostess_reservations: hostessReservations.rows,
  });
});

app.post("/api/hostess/reservations", auth, reservationManagementOnly, async (req, res) => {
  const { guest_name, guest_phone, slot_start, slot_end, reservation_date } = req.body;
  if (!guest_name || String(guest_name).trim().length < 2) return fail(res, 400, "שם האורח חייב להכיל לפחות 2 תווים");
  const guestPhoneDigits = String(guest_phone ?? "").replace(/\D/g, "");
  if (guestPhoneDigits.length !== 10) return fail(res, 400, "טלפון האורח חייב להכיל בדיוק 10 ספרות");
  if (!reservation_date) return fail(res, 400, "יש לבחור תאריך");
  const today = new Date().toISOString().slice(0, 10);
  if (reservation_date < today) return fail(res, 400, "ניתן לבחור תאריך עתידי בלבד");
  const valid = tableSlots.some((s) => s[0] === slot_start && s[1] === slot_end);
  if (!valid) return fail(res, 400, "סלוט לא חוקי");
  const taken = await query(
    `SELECT id FROM table_reservations WHERE slot_start=$1 AND slot_end=$2 AND reservation_date=$3
     UNION ALL
     SELECT id FROM hostess_reservations WHERE slot_start=$1 AND slot_end=$2 AND reservation_date=$3`,
    [slot_start, slot_end, reservation_date]
  );
  if (taken.rows[0]) return fail(res, 400, "הסלוט כבר תפוס");
  const result = await query(
    `INSERT INTO hostess_reservations (guest_name,guest_phone,slot_start,slot_end,reservation_date,created_by)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [String(guest_name).trim(), guestPhoneDigits, slot_start, slot_end, reservation_date, req.user.id]
  );
  res.status(201).json(result.rows[0]);
});

app.delete("/api/hostess/reservations/:source/:id", auth, reservationManagementOnly, async (req, res) => {
  const { source, id } = req.params;
  if (!["user", "hostess"].includes(source)) return fail(res, 400, "מקור הזמנה לא תקף");
  if (source === "user") {
    await query("DELETE FROM table_reservations WHERE id=$1", [id]);
    return res.json({ message: "התור של הלקוח בוטל" });
  }
  await query("DELETE FROM hostess_reservations WHERE id=$1", [id]);
  return res.json({ message: "הזמנה של המארחת בוטלה" });
});

app.post("/api/club-requests", auth, async (req, res) => {
  const { reason } = req.body;
  if (!reason) return fail(res, 400, "יש לציין סיבה");
  const user = (await query("SELECT is_club_member FROM users WHERE id=$1", [req.user.id])).rows[0];
  if (user?.is_club_member) return fail(res, 400, "כבר הצטרפת למועדון הלקוחות");
  const existing = await query("SELECT * FROM club_requests WHERE user_id=$1", [req.user.id]);
  if (existing.rows[0]) return fail(res, 400, "כבר קיימת בקשה");
  const result = await query("INSERT INTO club_requests (user_id,reason) VALUES ($1,$2) RETURNING *", [req.user.id, reason]);
  res.status(201).json(result.rows[0]);
});

app.get("/api/club-requests/me", auth, async (req, res) => {
  const result = await query("SELECT * FROM club_requests WHERE user_id=$1", [req.user.id]);
  res.json(result.rows[0] || null);
});

app.get("/api/admin/users", auth, adminPanelOnly, async (_req, res) => {
  const result = await query("SELECT id,name,email,address,role,is_club_member,loyalty_points,created_at FROM users ORDER BY id");
  res.json(result.rows);
});

app.post("/api/admin/users", auth, adminPanelOnly, async (req, res) => {
  const { name, email, password, address, role, is_club_member } = req.body;
  if (!name || !email || !password || !address || !role) return fail(res, 400, "נתונים חסרים");
  const hash = await bcrypt.hash(password, 10);
  const result = await query(
    `INSERT INTO users (name,email,password_hash,address,role,is_club_member)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id,name,email,address,role,is_club_member,loyalty_points,created_at`,
    [name, email.toLowerCase(), hash, address, role, Boolean(is_club_member)]
  );
  res.status(201).json(result.rows[0]);
});

app.put("/api/admin/users/:id", auth, adminPanelOnly, async (req, res) => {
  const { name, email, address, role, is_club_member, loyalty_points } = req.body;
  const result = await query(
    `UPDATE users SET name=$1,email=$2,address=$3,role=$4,is_club_member=$5,loyalty_points=$6 WHERE id=$7
     RETURNING id,name,email,address,role,is_club_member,loyalty_points,created_at`,
    [name, email.toLowerCase(), address, role, Boolean(is_club_member), Number(loyalty_points || 0), req.params.id]
  );
  if (!result.rows[0]) return fail(res, 404, "משתמש לא נמצא");
  res.json(result.rows[0]);
});

app.post("/api/admin/users/:id/add-points", auth, adminPanelOnly, async (req, res) => {
  const amount = Number(req.body.amount || 0);
  if (!amount || amount <= 0) return fail(res, 400, "כמות נקודות לא תקינה");
  const result = await query(
    `UPDATE users SET loyalty_points = loyalty_points + $1 WHERE id=$2
     RETURNING id,name,email,address,role,is_club_member,loyalty_points`,
    [amount, req.params.id]
  );
  if (!result.rows[0]) return fail(res, 404, "משתמש לא נמצא");
  res.json(result.rows[0]);
});

app.delete("/api/admin/users/:id", auth, adminPanelOnly, async (req, res) => {
  await query("DELETE FROM users WHERE id=$1", [req.params.id]);
  res.json({ message: "המשתמש נמחק" });
});

app.get("/api/admin/dishes", auth, adminPanelOnly, async (_req, res) => {
  const result = await query("SELECT * FROM dishes ORDER BY id");
  res.json(result.rows);
});

app.post("/api/admin/dishes", auth, adminPanelOnly, async (req, res) => {
  const { name, description, image_url, category, price } = req.body;
  const result = await query(
    "INSERT INTO dishes (name,description,image_url,category,is_system,price) VALUES ($1,$2,$3,$4,FALSE,$5) RETURNING *",
    [name, description, image_url, category || "עיקריות", price]
  );
  res.status(201).json(result.rows[0]);
});

app.put("/api/admin/dishes/:id", auth, adminPanelOnly, async (req, res) => {
  const { name, description, image_url, category, price } = req.body;
  const result = await query(
    "UPDATE dishes SET name=$1,description=$2,image_url=$3,category=$4,price=$5 WHERE id=$6 RETURNING *",
    [name, description, image_url, category || "עיקריות", price, req.params.id]
  );
  res.json(result.rows[0]);
});

app.delete("/api/admin/dishes/:id", auth, adminPanelOnly, async (req, res) => {
  await query("DELETE FROM dishes WHERE id=$1", [req.params.id]);
  res.json({ message: "המנה נמחקה" });
});

app.get("/api/admin/club-requests", auth, adminPanelOnly, async (_req, res) => {
  const result = await query(
    `SELECT c.*, u.name, u.email FROM club_requests c
     JOIN users u ON u.id=c.user_id ORDER BY c.created_at DESC`
  );
  res.json(result.rows);
});

app.put("/api/admin/club-requests/:id", auth, adminPanelOnly, async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected"].includes(status)) return fail(res, 400, "סטטוס לא חוקי");
  const requestResult = await query("UPDATE club_requests SET status=$1 WHERE id=$2 RETURNING *", [status, req.params.id]);
  if (!requestResult.rows[0]) return fail(res, 404, "בקשה לא נמצאה");
  if (status === "approved") {
    await query("UPDATE users SET is_club_member=TRUE WHERE id=$1", [requestResult.rows[0].user_id]);
  }
  res.json(requestResult.rows[0]);
});

app.post("/api/admin/reset-system", auth, adminOnly, async (_req, res) => {
  await resetRuntimeData();
  res.json({ message: "איפוס נתונים בוצע בהצלחה" });
});

app.use(express.static(clientDistPath));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(clientDistPath, "index.html"));
});

app.use((err, _req, res, _next) => {
  console.error(err);
  fail(res, 500, "שגיאת שרת פנימית");
});

async function start() {
  await migrate();
  if (String(process.env.SEED_ON_START || "true") === "true") await seedDb();
  app.listen(PORT, () => {
    console.log(`Server running on ${PORT}`);
  });
}

start().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
