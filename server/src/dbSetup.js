import bcrypt from "bcrypt";
import { query } from "./db.js";

export async function migrate() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      address TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'restaurant_manager', 'hostess')),
      is_club_member BOOLEAN NOT NULL DEFAULT FALSE,
      loyalty_points NUMERIC(10,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS dishes (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'עיקריות',
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      price NUMERIC(10,2) NOT NULL
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS food_orders (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_type TEXT NOT NULL CHECK (order_type IN ('pickup', 'delivery')),
      coupon_code TEXT,
      subtotal NUMERIC(10,2) NOT NULL,
      delivery_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
      club_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
      coupon_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
      points_used NUMERIC(10,2) NOT NULL DEFAULT 0,
      points_earned NUMERIC(10,2) NOT NULL DEFAULT 0,
      final_price NUMERIC(10,2) NOT NULL,
      pickup_time TEXT,
      payment_last4 TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS food_order_items (
      id SERIAL PRIMARY KEY,
      food_order_id INTEGER NOT NULL REFERENCES food_orders(id) ON DELETE CASCADE,
      dish_id INTEGER NOT NULL REFERENCES dishes(id),
      dish_name TEXT NOT NULL,
      base_price NUMERIC(10,2) NOT NULL,
      quantity INTEGER NOT NULL
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS table_reservations (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slot_start TEXT NOT NULL,
      slot_end TEXT NOT NULL,
      reservation_date DATE NOT NULL DEFAULT CURRENT_DATE
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS hostess_reservations (
      id SERIAL PRIMARY KEY,
      guest_name TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      slot_start TEXT NOT NULL,
      slot_end TEXT NOT NULL,
      reservation_date DATE NOT NULL DEFAULT CURRENT_DATE,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS club_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS loyalty_points NUMERIC(10,2) NOT NULL DEFAULT 0;`);
  await query(`ALTER TABLE food_orders ADD COLUMN IF NOT EXISTS points_used NUMERIC(10,2) NOT NULL DEFAULT 0;`);
  await query(`ALTER TABLE food_orders ADD COLUMN IF NOT EXISTS points_earned NUMERIC(10,2) NOT NULL DEFAULT 0;`);
  await query(`ALTER TABLE dishes ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'עיקריות';`);
  await query(`ALTER TABLE dishes ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE;`);
  await query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'users_role_check'
          AND table_name = 'users'
      ) THEN
        ALTER TABLE users DROP CONSTRAINT users_role_check;
      END IF;
      ALTER TABLE users
      ADD CONSTRAINT users_role_check
      CHECK (role IN ('customer', 'admin', 'restaurant_manager', 'hostess'));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$;
  `);

  await query(`
    UPDATE users
    SET address = TRIM(regexp_replace(address, ' שבתל אביב$', '')) || ', תל אביב'
    WHERE address NOT LIKE '%, %' AND address ~ ' שבתל אביב$';
  `);
  await query(`
    UPDATE users
    SET address = TRIM(regexp_replace(address, ' שברמת גן$', '')) || ', רמת גן'
    WHERE address NOT LIKE '%, %' AND address ~ ' שברמת גן$';
  `);
}

export async function resetDb({ seed = false }) {
  await query(`
    DROP TABLE IF EXISTS food_order_item_options CASCADE;
    DROP TABLE IF EXISTS food_order_items;
    DROP TABLE IF EXISTS food_orders;
    DROP TABLE IF EXISTS dish_options CASCADE;
    DROP TABLE IF EXISTS dishes;
    DROP TABLE IF EXISTS hostess_reservations;
    DROP TABLE IF EXISTS table_reservations;
    DROP TABLE IF EXISTS club_requests;
    DROP TABLE IF EXISTS users;
  `);

  await migrate();
  if (seed) await seedDb();
}

export async function seedDb() {
  const customerPass = await bcrypt.hash("customer123", 10);
  const adminPass = await bcrypt.hash("admin123", 10);
  const managerPass = await bcrypt.hash("manager123", 10);
  const hostessPass = await bcrypt.hash("hostess123", 10);

  await query(
    `INSERT INTO users (name, email, password_hash, address, role, is_club_member, loyalty_points)
     VALUES
     ('ינאי', 'customer@gmail.com', $1, 'זליג 15, תל אביב', 'customer', FALSE, 0),
     ('ירין', 'admin@gmail.com', $2, 'אלוף דוד 203, רמת גן', 'admin', TRUE, 0),
     ('נתן', 'manager@gmail.com', $3, 'דרך השלום 12, תל אביב', 'restaurant_manager', FALSE, 0),
     ('מאיה', 'hostess@gmail.com', $4, 'הבנים 5, רמת גן', 'hostess', FALSE, 0)
     ON CONFLICT (email) DO UPDATE SET
       name = EXCLUDED.name,
       password_hash = EXCLUDED.password_hash,
       address = EXCLUDED.address,
       role = EXCLUDED.role,
       is_club_member = EXCLUDED.is_club_member,
       loyalty_points = EXCLUDED.loyalty_points`,
    [customerPass, adminPass, managerPass, hostessPass]
  );

  await query(`
    INSERT INTO dishes (name, description, image_url, category, is_system, price) VALUES
    ('אטריות שיאן חריפות', 'אטריות בעבודת יד עם רוטב פלפל סצ''ואן', 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=75', 'עיקריות', TRUE, 58),
    ('באו מאודה', 'לחמניית באו עם בקר מפורק ורוטב הויסין', 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=900&q=75', 'ראשונות', TRUE, 42),
    ('עוף קונג פאו', 'עוף מוקפץ עם בוטנים, פלפל יבש ובצל ירוק', 'https://images.unsplash.com/photo-1525755662778-989d0524087e?auto=format&fit=crop&w=900&q=75', 'עיקריות', TRUE, 64),
    ('חצ''פורי גבינות', 'מאפה חם בסגנון מסורתי עם תערובת גבינות וביצה במרכז', 'https://d3o5sihylz93ps.cloudfront.net/wp-content/uploads/2020/07/15111812/%D7%97%D7%A6%D7%A4%D7%95%D7%A8%D7%99-%D7%A1%D7%99%D7%A8%D7%94-Small.jpg', 'עיקריות', TRUE, 54),
    ('פטריות מוקפצות', 'פטריות טריות מוקפצות עם שום, ג''ינג''ר וסויה עדינה', 'https://www.kal-lehachana.co.il/wp-content/uploads/2024/04/%D7%A4%D7%98%D7%A8%D7%99%D7%95%D7%AA-%D7%9E%D7%95%D7%A7%D7%A4%D7%A6%D7%95%D7%AA-%D7%91%D7%A8%D7%95%D7%98%D7%91-%D7%90%D7%A1%D7%99%D7%99%D7%AA%D7%99-7.jpg', 'ראשונות', TRUE, 38),
    ('סושי שף', 'קומבינציית סושי טרייה עם דג, אבוקדו ואורז מתובל', 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=900&q=75', 'עיקריות', TRUE, 72),
    ('מוצ''י', 'קינוח יפני רך במילוי קרמי בטעמים משתנים', 'https://kirbiecravings.com/wp-content/uploads/2016/09/mochi-ice-cream-034.jpg', 'קינוחים', TRUE, 32),
    ('פנקייק דוריאקי', 'פנקייק יפני אוורירי במילוי מתוק בסגנון קלאסי', 'https://plantbasednews.org/app/uploads/2025/01/vegan-dorayaki-pancakes.jpg', 'קינוחים', TRUE, 36),
    ('תה באבל', 'משקה תה קר עם פניני טפיוקה בטעם קלאסי', 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=900&q=75', 'שתייה', TRUE, 24),
    ('סאקה', 'משקה סאקה יפני מסורתי להגשה קרה או חמימה', 'https://www.thespruceeats.com/thmb/pgU7XolcYCw0Op3Wkl-Sel7DVAs=/1500x0/filters:no_upscale():max_bytes(150000):strip_icc()/Sake-561129715-57758f345f9b585875bb7958.jpg', 'שתייה', TRUE, 29)
    ON CONFLICT (name) DO UPDATE SET
      description = EXCLUDED.description,
      image_url = EXCLUDED.image_url,
      category = EXCLUDED.category,
      is_system = EXCLUDED.is_system,
      price = EXCLUDED.price
  `);
}

/**
 * איפוס נתונים ריצתיים: מוחק הזמנות, הזמנות שולחן, בקשות מועדון, משתמשים שלא מוגדרים כחשבונות דמו,
 * ומנות לא־מערכתיות — ואז מריץ seed כדי לשחזר את משתמשי הבדיקה (4 תפקידים) והתפריט הבסיסי.
 * טבלאות קיימות בלבד (ללא food_order_item_options / dish_options שלא נוצרו ב־migrate).
 */
export async function resetRuntimeData() {
  await query(`DELETE FROM food_order_items;`);
  await query(`DELETE FROM food_orders;`);
  await query(`DELETE FROM table_reservations;`);
  await query(`DELETE FROM hostess_reservations;`);
  await query(`DELETE FROM club_requests;`);
  await query(`
    DELETE FROM users
    WHERE email NOT IN ('customer@gmail.com', 'admin@gmail.com', 'manager@gmail.com', 'hostess@gmail.com');
  `);
  await query(`DELETE FROM dishes WHERE is_system = FALSE;`);
  await seedDb();
}
