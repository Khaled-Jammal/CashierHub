const Database = require("better-sqlite3");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

function toCashierHubImageUrl(imageUrl) {
  if (!imageUrl) return null;
  const value = String(imageUrl);
  if (value.startsWith("cashierhub-image://")) return value;
  let filePath = value;
  if (value.startsWith("file://")) {
    try {
      filePath = fileURLToPath(value);
    } catch {
      return null;
    }
  }
  if (/^https?:\/\//i.test(filePath) || /^data:/i.test(filePath)) return filePath;
  if (!path.isAbsolute(filePath)) return filePath;
  return `cashierhub-image://local/${encodeURIComponent(filePath)}`;
}

const INITIAL_ADMIN_HASH = "c9db9207da84a26bf9d2dcd3369b046a:2c3ac49ea093baec131841b8d5c0a188cc9889b92369619c226caa74d048873ca1b64093c13c9afa86c8a59138682aff5ed7a6ba2f995267c673c47fd86a6966";
const DEFAULT_CATEGORIES = ["Coffee", "Juice", "Food", "Snack", "Dessert", "Candy", "Bar"];
const SAMPLE_PRODUCTS = [
  ["Caramel Latte", "Coffee", 4.5, 30],
  ["Iced Americano", "Coffee", 3.75, 30],
  ["Cappuccino", "Coffee", 4.25, 30],
  ["Fresh Orange Juice", "Juice", 5, 30],
  ["Chocolate Cake", "Dessert", 6.5, 30],
  ["Croissant", "Snack", 3.25, 30],
  ["Club Sandwich", "Food", 8.5, 30],
  ["French Fries", "Snack", 4, 30],
  ["Cheeseburger", "Food", 9.25, 30],
  ["Berry Smoothie", "Juice", 5.5, 30],
  ["Chocolate Donut", "Dessert", 2.75, 30],
  ["Cheese Pizza", "Food", 7.5, 30],
];

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function verifyPassword(password, storedHash) {
  const [saltHex, hashHex] = storedHash.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function normalizeCartItems(items) {
  if (!Array.isArray(items)) throw new Error("Order items must be a list.");
  const quantities = new Map();
  for (const item of items) {
    if (!Number.isInteger(item.id) || item.id < 1 || !Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new Error("Invalid item in this order.");
    }
    const quantity = (quantities.get(item.id) || 0) + item.quantity;
    if (quantity > 9999) throw new Error("An order cannot contain more than 9,999 of one product.");
    quantities.set(item.id, quantity);
  }
  return Array.from(quantities, ([id, quantity]) => ({ id, quantity }));
}

function dateKey(date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(value) {
  const date = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid report date.");
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  parsed.setUTCHours(0, 0, 0, 0);
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new Error("Choose a valid report date.");
  }
  return date;
}

function localDateFromKey(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(date, count) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + count);
  return result;
}

function startOfWeek(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function initializeDatabase(userDataPath) {
  const databaseFolder = path.join(userDataPath, "database");
  fs.mkdirSync(databaseFolder, { recursive: true });

  const dbPath = path.join(databaseFolder, "cashierhub.db");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'cashier')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price REAL NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      category_id INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(category_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER,
      quantity INTEGER NOT NULL,
      price REAL NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      setting_key TEXT NOT NULL UNIQUE,
      setting_value TEXT
    );
  `);

  ensureColumn(db, "users", "account_status", "TEXT NOT NULL DEFAULT 'approved'");
  ensureColumn(db, "users", "must_change_password", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "users", "subscription_start", "TEXT");
  ensureColumn(db, "users", "subscription_end", "TEXT");
  ensureColumn(db, "users", "company_name", "TEXT");
  const requestedReset = db.prepare("SELECT id FROM users WHERE lower(username) = lower(?) OR lower(username) = lower(?)").get("mhamadjammal", "mhmadjammal@gmail.com");
  if (requestedReset) {
    db.prepare(`
      UPDATE users
      SET password_hash = ?, must_change_password = 0
      WHERE id = ?
    `).run(hashPassword("12345678"), requestedReset.id);
    db.prepare("UPDATE users SET username = ? WHERE id = ?").run("mhmadjammal@gmail.com", requestedReset.id);
  }
  db.prepare(`
    UPDATE users
    SET account_status = 'pending'
    WHERE role = 'admin'
      AND company_name IS NOT NULL
      AND (subscription_end IS NULL OR trim(subscription_end) = '')
  `).run();
  ensureColumn(db, "products", "price_lbp", "REAL");
  ensureColumn(db, "products", "image_path", "TEXT");
  ensureColumn(db, "products", "image_fit", "TEXT NOT NULL DEFAULT 'cover'");
  ensureColumn(db, "products", "is_active", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "products", "stock_tracked", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "orders", "currency", "TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(db, "orders", "payment_method", "TEXT NOT NULL DEFAULT 'Cash'");
  ensureColumn(db, "orders", "user_id", "INTEGER REFERENCES users(id)");
  ensureColumn(db, "order_items", "product_name", "TEXT");

  db.exec(`
    CREATE TABLE IF NOT EXISTS draft_carts (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      items_json TEXT NOT NULL DEFAULT '[]',
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_method TEXT NOT NULL DEFAULT 'Card',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      preference_key TEXT NOT NULL CHECK(preference_key IN ('imageSize', 'fontSize', 'toolbarSize')),
      preference_value INTEGER NOT NULL CHECK(preference_value BETWEEN 0 AND 100),
      PRIMARY KEY (user_id, preference_key)
    );
  `);

  const seed = db.transaction(() => {
    const hasExistingData = db.prepare(`
      SELECT EXISTS(SELECT 1 FROM users)
          OR EXISTS(SELECT 1 FROM categories)
          OR EXISTS(SELECT 1 FROM products)
          OR EXISTS(SELECT 1 FROM orders)
          OR EXISTS(SELECT 1 FROM settings) AS initialized
    `).get().initialized;
    const superAdmin = db.prepare("SELECT id FROM users WHERE lower(username) = 'khaledjammal'").get();
    const oldEmailAdmin = db.prepare("SELECT id FROM users WHERE lower(username) in ('khaledjammal2020@gmail.com','khaledjammal@gmail.com','khaledjammal@cashierhub')").get();
    if (superAdmin && oldEmailAdmin && superAdmin.id !== oldEmailAdmin.id) {
      db.prepare("DELETE FROM users WHERE id = ?").run(oldEmailAdmin.id);
    } else if (superAdmin) {
      db.prepare(`
        UPDATE users
        SET username = ?, password_hash = ?, role = 'admin',
            account_status = 'approved', must_change_password = 0
        WHERE id = ?
      `).run("khaledjammal@cashierhub", INITIAL_ADMIN_HASH, superAdmin.id);
    }
    if (oldEmailAdmin && oldEmailAdmin.id !== superAdmin?.id) {
      db.prepare(`
        UPDATE users
        SET username = ?, password_hash = ?, role = 'admin',
            account_status = 'approved', must_change_password = 0
        WHERE id = ?
      `).run("khaledjammal@cashierhub", INITIAL_ADMIN_HASH, oldEmailAdmin.id);
    }
    if (!superAdmin && !oldEmailAdmin) {
      db.prepare(`
        INSERT INTO users (username, password_hash, role, account_status, must_change_password)
        VALUES (?, ?, 'admin', 'approved', 0)
      `).run("khaledjammal@cashierhub", INITIAL_ADMIN_HASH);
    }

    const addCategory = db.prepare("INSERT OR IGNORE INTO categories (name) VALUES (?)");
    if (!hasExistingData) {
      for (const name of DEFAULT_CATEGORIES) addCategory.run(name);
    }

    const productCount = db.prepare("SELECT COUNT(*) AS count FROM products").get().count;
    if (!hasExistingData && productCount === 0) {
      const getCategory = db.prepare("SELECT id FROM categories WHERE name = ?");
      const addProduct = db.prepare(`
        INSERT INTO products (name, price, price_lbp, stock, category_id)
        VALUES (?, ?, NULL, ?, ?)
      `);
      for (const [name, category, price, stock] of SAMPLE_PRODUCTS) {
        addProduct.run(name, price, stock, getCategory.get(category).id);
      }
    }

    const addSetting = db.prepare("INSERT OR IGNORE INTO settings (setting_key, setting_value) VALUES (?, ?)");
    addSetting.run("currency", "USD");
    addSetting.run("theme", "light");
    addSetting.run("sound", "true");
    addSetting.run("printerEnabled", "false");
    addSetting.run("printerName", "");
    addSetting.run("receiptPaperWidth", "80mm");
    addSetting.run("receiptCompanyName", "CashierHub");
    addSetting.run("receiptFooterLine1", "Thank you for choosing {company}");
    addSetting.run("receiptFooterLine2", "We hope to see you again soon :)");
    addSetting.run("receiptShowDate", "true");
    addSetting.run("receiptShowOrderId", "true");
    addSetting.run("receiptShowPaymentMethod", "true");
    addSetting.run("receiptShowCashier", "true");
    addSetting.run("receiptShowItems", "true");
    addSetting.run("receiptShowTotalLb", "true");
    addSetting.run("receiptShowTotalUsd", "true");
  });
  seed();

  console.log("CashierHub database initialized:", dbPath);
  return db;
}

function createStore(db) {
  const readSetting = db.prepare("SELECT setting_value FROM settings WHERE setting_key = ?");
  const writeSetting = db.prepare(`
    INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)
    ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value
  `);

  function getSettings() {
    const readOrDefault = (key, fallback) => readSetting.get(key)?.setting_value ?? fallback;
    return {
      currency: readSetting.get("currency")?.setting_value || "USD",
      theme: readSetting.get("theme")?.setting_value || "light",
      sound: readSetting.get("sound")?.setting_value !== "false",
      printer: {
        enabled: readSetting.get("printerEnabled")?.setting_value === "true",
        printerName: readOrDefault("printerName", ""),
        paperWidth: readOrDefault("receiptPaperWidth", "80mm"),
        companyName: readOrDefault("receiptCompanyName", "CashierHub"),
        footerLine1: readOrDefault("receiptFooterLine1", "Thank you for choosing {company}"),
        footerLine2: readOrDefault("receiptFooterLine2", "We hope to see you again soon :)"),
        showDate: readSetting.get("receiptShowDate")?.setting_value !== "false",
        showOrderId: readSetting.get("receiptShowOrderId")?.setting_value !== "false",
        showPaymentMethod: readSetting.get("receiptShowPaymentMethod")?.setting_value !== "false",
        showCashier: readSetting.get("receiptShowCashier")?.setting_value !== "false",
        showItems: readSetting.get("receiptShowItems")?.setting_value !== "false",
        showTotalLb: readSetting.get("receiptShowTotalLb")?.setting_value !== "false",
        showTotalUsd: readSetting.get("receiptShowTotalUsd")?.setting_value !== "false",
      },
    };
  }

  function setPrinterSettings(input) {
    if (!input || typeof input !== "object") throw new Error("Invalid printer settings.");
    const textSettings = {
      printerName: [input.printerName, 256],
      companyName: [input.companyName, 80],
      footerLine1: [input.footerLine1, 160],
      footerLine2: [input.footerLine2, 160],
    };
    for (const [, [value, maxLength]] of Object.entries(textSettings)) {
      if (typeof value !== "string" || value.trim().length > maxLength) throw new Error("Invalid printer settings.");
    }
    if (!input.companyName.trim()) throw new Error("Enter a company name for the receipt.");
    if (typeof input.enabled !== "boolean" || (input.enabled && !input.printerName.trim())) {
      throw new Error("Choose a printer before enabling automatic receipt printing.");
    }
    if (!["58mm", "80mm"].includes(input.paperWidth)) throw new Error("Choose a valid receipt paper width.");
    const booleanSettings = {
      showDate: "receiptShowDate",
      showOrderId: "receiptShowOrderId",
      showPaymentMethod: "receiptShowPaymentMethod",
      showCashier: "receiptShowCashier",
      showItems: "receiptShowItems",
      showTotalLb: "receiptShowTotalLb",
      showTotalUsd: "receiptShowTotalUsd",
    };
    for (const key of Object.keys(booleanSettings)) {
      if (typeof input[key] !== "boolean") throw new Error("Invalid printer settings.");
    }
    const values = {
      printerEnabled: String(input.enabled),
      printerName: input.printerName.trim(),
      receiptPaperWidth: input.paperWidth,
      receiptCompanyName: input.companyName.trim(),
      receiptFooterLine1: input.footerLine1.trim(),
      receiptFooterLine2: input.footerLine2.trim(),
    };
    for (const [key, settingKey] of Object.entries(booleanSettings)) {
      values[settingKey] = String(input[key]);
    }
    const save = db.transaction(() => {
      for (const [key, value] of Object.entries(values)) writeSetting.run(key, value);
    });
    save();
    return getSettings().printer;
  }

  function getProducts(includeInactive = false) {
    const rows = db.prepare(`
      SELECT p.id, p.name, p.price AS priceUsd, p.price_lbp AS priceLb, p.stock,
             p.image_path AS imageUrl, p.image_fit AS imageFit,
             p.is_active AS active, p.stock_tracked AS stockTracked, c.name AS category
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      ${includeInactive ? "" : "WHERE p.is_active = 1"}
      ORDER BY c.name, p.name
    `).all();
    return rows.map((row) => ({
      ...row,
      imageUrl: toCashierHubImageUrl(row.imageUrl),
      active: Boolean(row.active),
      stockTracked: Boolean(row.stockTracked),
    }));
  }

  function getCategories() {
    return db.prepare("SELECT name FROM categories ORDER BY name").all().map(({ name }) => name);
  }

  function getCategoryRecords() {
    return db.prepare(`
      SELECT c.id, c.name, COUNT(p.id) AS productCount
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.name
    `).all();
  }

  function saveCategory(input) {
    const name = String(input.name || "").trim();
    if (!name || name.length > 40) throw new Error("Section name must be between 1 and 40 characters.");
    const duplicate = db.prepare("SELECT id FROM categories WHERE lower(name) = lower(?)").get(name);
    if (duplicate && duplicate.id !== input.id) throw new Error("A section with that name already exists.");

    if (input.id != null) {
      if (!Number.isInteger(input.id)) throw new Error("Invalid section.");
      const result = db.prepare("UPDATE categories SET name = ? WHERE id = ?").run(name, input.id);
      if (result.changes === 0) throw new Error("Section was not found.");
      return input.id;
    }

    return db.prepare("INSERT INTO categories (name) VALUES (?)").run(name).lastInsertRowid;
  }

  function deleteCategory(id) {
    if (!Number.isInteger(id)) throw new Error("Invalid section.");
    const remove = db.transaction(() => {
      const category = db.prepare("SELECT id FROM categories WHERE id = ?").get(id);
      if (!category) throw new Error("Section was not found.");
      db.prepare("UPDATE products SET category_id = NULL WHERE category_id = ?").run(id);
      db.prepare("DELETE FROM categories WHERE id = ?").run(id);
    });
    remove();
  }

  function getUserPreferences(userId) {
    const preferences = { imageSize: 50, fontSize: 50, toolbarSize: 50 };
    const rows = db.prepare("SELECT preference_key, preference_value FROM user_preferences WHERE user_id = ?").all(userId);
    for (const row of rows) preferences[row.preference_key] = row.preference_value;
    return preferences;
  }

  function setUserPreference(userId, key, value) {
    const allowed = ["imageSize", "fontSize", "toolbarSize"];
    if (!allowed.includes(key) || !Number.isInteger(value) || value < 0 || value > 100) {
      throw new Error("Choose a size between 0% and 100%.");
    }
    db.prepare(`
      INSERT INTO user_preferences (user_id, preference_key, preference_value)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, preference_key) DO UPDATE SET preference_value = excluded.preference_value
    `).run(userId, key, value);
    return getUserPreferences(userId);
  }

  function login(username, password) {
    if (String(password || "").length > 128) return { ok: false, error: "Incorrect username or password." };
    const loginName = String(username || "").trim();
    let user = db.prepare("SELECT * FROM users WHERE lower(username) = lower(?)").get(loginName);
    if (!user && ["mhmadjammal", "mhmadjammal@gmail.com", "mhamadjammal", "mhamadjammal@gmail.com"].includes(loginName.toLowerCase())) {
      user = db.prepare(`
        SELECT * FROM users
        WHERE lower(username) in ('mhmadjammal@gmail.com','mhamadjammal','mhamadjammal@gmail.com')
        ORDER BY CASE WHEN lower(username)='mhmadjammal@gmail.com' THEN 0 ELSE 1 END
        LIMIT 1
      `).get();
    }
    if (!user || !verifyPassword(String(password || ""), user.password_hash)) {
      return { ok: false, error: "Incorrect username or password." };
    }
    if (user.account_status === "pending") return { ok: false, error: "Your account is waiting for admin approval." };
    if (user.account_status !== "approved") return { ok: false, error: "This account was not approved. Contact an administrator." };
    const isCompanyAdmin = user.role === "admin" && Boolean(user.company_name);
    if ((user.role !== "admin" || isCompanyAdmin) && user.subscription_start) {
      const start = new Date(`${user.subscription_start}T00:00:00`);
      if (!Number.isNaN(start.getTime()) && Date.now() < start.getTime()) {
        return { ok: false, error: `This account starts on ${user.subscription_start}.` };
      }
    }
    if ((user.role !== "admin" || isCompanyAdmin) && user.subscription_end) {
      const end = new Date(`${user.subscription_end}T23:59:59`);
      if (!Number.isNaN(end.getTime()) && Date.now() > end.getTime()) {
        return { ok: false, locked: true, error: "To renew your account, please contact the administrator or pay the amount due." };
      }
    }
    return {
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        mustChangePassword: Boolean(user.must_change_password),
      },
    };
  }

  function getSessionUser(userId) {
    const user = db.prepare(`
      SELECT id, username, role, account_status, must_change_password,
             subscription_start, subscription_end, company_name
      FROM users WHERE id = ?
    `).get(userId);
    if (!user || user.account_status !== "approved") return null;
    const isCompanyAdmin = user.role === "admin" && Boolean(user.company_name);
    if ((user.role !== "admin" || isCompanyAdmin) && user.subscription_start) {
      const start = new Date(`${user.subscription_start}T00:00:00`);
      if (!Number.isNaN(start.getTime()) && Date.now() < start.getTime()) return null;
    }
    if ((user.role !== "admin" || isCompanyAdmin) && user.subscription_end) {
      const end = new Date(`${user.subscription_end}T23:59:59`);
      if (!Number.isNaN(end.getTime()) && Date.now() > end.getTime()) return null;
    }
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      mustChangePassword: Boolean(user.must_change_password),
    };
  }

  function registerCashier(username, password) {
    const name = String(username || "").trim();
    if (name.length < 3 || name.length > 32) throw new Error("Username must be between 3 and 32 characters.");
    if (String(password || "").length < 8 || String(password).length > 128) throw new Error("Password must be between 8 and 128 characters.");
    if (db.prepare("SELECT 1 FROM users WHERE lower(username) = lower(?)").get(name)) {
      throw new Error("That username is already in use.");
    }
    db.prepare(`
      INSERT INTO users (username, password_hash, role, account_status)
      VALUES (?, ?, 'cashier', 'pending')
    `).run(name, hashPassword(password));
    return { ok: true };
  }

  function registerAccount(username, password, accountType, companyName) {
    const name = String(username || "").trim();
    const type = ["company_admin", "worker"].includes(accountType) ? accountType : "worker";
    if (name.length < 3 || name.length > 32) throw new Error("Username must be between 3 and 32 characters.");
    if (String(password || "").length < 8 || String(password).length > 128) throw new Error("Password must be between 8 and 128 characters.");
    if (db.prepare("SELECT 1 FROM users WHERE lower(username) = lower(?)").get(name)) {
      throw new Error("That username is already in use.");
    }
    if (type === "company_admin" && !String(companyName || "").trim()) {
      throw new Error("Company name is required.");
    }
    db.prepare(`
      INSERT INTO users (username, password_hash, role, account_status, company_name)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      name,
      hashPassword(password),
      type === "company_admin" ? "admin" : "cashier",
      "pending",
      type === "company_admin" ? String(companyName).trim() : null,
    );
    return { ok: true };
  }

  function listUsers() {
    return db.prepare(`
      SELECT id, username, role, account_status AS status, created_at AS createdAt,
             subscription_start AS subscriptionStart, subscription_end AS subscriptionEnd,
             company_name AS companyName
      FROM users ORDER BY CASE account_status WHEN 'pending' THEN 0 ELSE 1 END, username
    `).all();
  }

  function reviewCashier(id, decision, subscriptionStart, subscriptionEnd) {
    if (!Number.isInteger(id) || !["approved", "rejected"].includes(decision)) {
      throw new Error("Invalid account review request.");
    }
    if (decision === "approved") {
      if (!subscriptionStart || !subscriptionEnd) throw new Error("Choose a start date and end date.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(subscriptionStart) || !/^\d{4}-\d{2}-\d{2}$/.test(subscriptionEnd)) {
        throw new Error("Choose valid subscription dates.");
      }
      if (subscriptionEnd < subscriptionStart) throw new Error("The end date must be on or after the start date.");
    }
    const result = db.prepare(`
      UPDATE users
      SET account_status = ?,
          subscription_start = ?,
          subscription_end = ?
      WHERE id = ? AND account_status = 'pending'
        AND (role = 'cashier' OR (role = 'admin' AND company_name IS NOT NULL))
    `).run(decision, decision === "approved" ? subscriptionStart : null, decision === "approved" ? subscriptionEnd : null, id);
    if (result.changes === 0) throw new Error("This pending cashier account was not found.");
  }

  function deleteUser(id) {
    if (!Number.isInteger(id)) throw new Error("Invalid user.");
    const user = db.prepare("SELECT username FROM users WHERE id = ?").get(id);
    if (!user) throw new Error("User was not found.");
    if (String(user.username).trim().toLowerCase() === "khaledjammal@cashierhub") {
      throw new Error("The super admin account cannot delete itself.");
    }
    db.prepare("UPDATE orders SET user_id = NULL WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM draft_carts WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM user_preferences WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
  }

  function changePassword(userId, currentPassword, newPassword) {
    if (String(newPassword || "").length < 8 || String(newPassword).length > 128) throw new Error("New password must be between 8 and 128 characters.");
    const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId);
    if (!user || !verifyPassword(String(currentPassword || ""), user.password_hash)) {
      throw new Error("Current password is incorrect.");
    }
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?")
      .run(hashPassword(newPassword), userId);
  }

  function saveProduct(input) {
    const name = String(input.name || "").trim();
    const category = String(input.category || "").trim();
    const priceUsd = Number(input.priceUsd);
    const priceLb = input.priceLb === "" || input.priceLb == null ? null : Number(input.priceLb);
    if (input.trackStock !== undefined && typeof input.trackStock !== "boolean") {
      throw new Error("Invalid stock tracking option.");
    }
    const stockTracked = input.trackStock === undefined
      ? input.stock !== undefined && input.stock !== null && input.stock !== ""
      : input.trackStock;
    const stock = stockTracked ? Number(input.stock) : 0;
    const imageFit = input.imageFit || "cover";
    if (!name || name.length > 100) throw new Error("Product name is required and must be under 100 characters.");
    if (!category || category.length > 40) throw new Error("Choose or enter a valid category.");
    if (!Number.isFinite(priceUsd) || priceUsd < 0) throw new Error("Enter a valid USD price.");
    if (priceLb !== null && (!Number.isInteger(priceLb) || priceLb < 0)) throw new Error("LB price must be a whole number of 0 or more.");
    if (stockTracked && (!Number.isInteger(stock) || stock < 0)) throw new Error("Stock must be a whole number of 0 or more.");
    if (!["cover", "contain"].includes(imageFit)) throw new Error("Choose how the photo fits its frame.");

    const existingCategory = db.prepare("SELECT id FROM categories WHERE lower(name) = lower(?)").get(category);
    const categoryId = existingCategory?.id || saveCategory({ name: category });
    const imagePath = input.imageUrl ? String(input.imageUrl) : null;

    if (input.id) {
      const result = db.prepare(`
        UPDATE products
        SET name = ?, price = ?, price_lbp = ?, stock = ?, stock_tracked = ?, category_id = ?,
            image_path = ?, image_fit = ?, is_active = 1
        WHERE id = ?
      `).run(name, priceUsd, priceLb, stock, Number(stockTracked), categoryId, imagePath, imageFit, input.id);
      if (result.changes === 0) throw new Error("Product was not found.");
      return input.id;
    }

    return db.prepare(`
      INSERT INTO products (name, price, price_lbp, stock, stock_tracked, category_id, image_path, image_fit)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(name, priceUsd, priceLb, stock, Number(stockTracked), categoryId, imagePath, imageFit).lastInsertRowid;
  }

  function deleteProduct(id) {
    const result = db.prepare("UPDATE products SET is_active = 0 WHERE id = ? AND is_active = 1").run(id);
    if (result.changes === 0) throw new Error("Product was not found or is already removed.");
  }

  function getDraft(userId) {
    const draft = db.prepare("SELECT items_json AS items, currency, payment_method AS paymentMethod FROM draft_carts WHERE user_id = ?").get(userId);
    if (!draft) return { items: [], currency: getSettings().currency, paymentMethod: "Card" };
    let items;
    try {
      items = JSON.parse(draft.items);
    } catch (error) {
      console.error("Could not read saved cashier draft:", error);
      items = [];
    }
    return { items, currency: draft.currency, paymentMethod: draft.paymentMethod };
  }

  function saveDraft({ userId, items, currency, paymentMethod }) {
    const validatedItems = normalizeCartItems(items);
    if (!["USD", "LB"].includes(currency)) throw new Error("Choose USD or LB currency.");
    if (!["Cash", "Card", "Mobile"].includes(paymentMethod)) throw new Error("Choose a valid payment method.");
    db.prepare(`
      INSERT INTO draft_carts (user_id, items_json, currency, payment_method, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        items_json = excluded.items_json,
        currency = excluded.currency,
        payment_method = excluded.payment_method,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, JSON.stringify(validatedItems), currency, paymentMethod);
  }

  function checkout({ userId, items, currency, paymentMethod }) {
    const validatedItems = normalizeCartItems(items);
    if (validatedItems.length === 0) throw new Error("Add at least one product before charging.");
    if (!["USD", "LB"].includes(currency)) throw new Error("Choose USD or LB currency.");
    if (!["Cash", "Card", "Mobile"].includes(paymentMethod)) throw new Error("Choose a valid payment method.");

    const createOrder = db.transaction(() => {
      const selectedItems = [];
      let subtotal = 0;
      for (const item of validatedItems) {
        const product = db.prepare(`
          SELECT id, name, price AS priceUsd, price_lbp AS priceLb, stock, stock_tracked AS stockTracked
          FROM products WHERE id = ? AND is_active = 1
        `).get(item.id);
        if (!product) throw new Error("A product in this order is no longer available.");
        if (product.stockTracked && product.stock < item.quantity) throw new Error(`Not enough stock for ${product.name}.`);
        const price = currency === "USD" ? product.priceUsd : product.priceLb;
        if (price == null) throw new Error(`Set an LB price for ${product.name} before charging in LB.`);
        selectedItems.push({ ...product, quantity: item.quantity, price });
        subtotal += price * item.quantity;
      }

      const precision = currency === "USD" ? 100 : 1;
      const total = Math.round((subtotal + Number.EPSILON) * precision) / precision;
      const getTotal = (priceKey, digits) => {
        if (selectedItems.some((item) => item[priceKey] == null)) return null;
        const sum = selectedItems.reduce((value, item) => value + item[priceKey] * item.quantity, 0);
        const factor = 10 ** digits;
        return Math.round((sum + Number.EPSILON) * factor) / factor;
      };
      const insertOrder = db.prepare(`
        INSERT INTO orders (total, status, currency, payment_method, user_id)
        VALUES (?, 'completed', ?, ?, ?)
      `);
      const orderId = insertOrder.run(total, currency, paymentMethod, userId).lastInsertRowid;
      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, price)
        VALUES (?, ?, ?, ?, ?)
      `);
      const updateStock = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ?");
      for (const item of selectedItems) {
        insertItem.run(orderId, item.id, item.name, item.quantity, item.price);
        if (item.stockTracked) updateStock.run(item.quantity, item.id);
      }
      db.prepare("DELETE FROM draft_carts WHERE user_id = ?").run(userId);
      return {
        id: orderId,
        subtotal,
        total,
        currency,
        paymentMethod,
        cashier: db.prepare("SELECT username FROM users WHERE id = ?").get(userId)?.username || "",
        createdAt: db.prepare("SELECT created_at FROM orders WHERE id = ?").get(orderId).created_at,
        items: selectedItems.map(({ id, name, quantity, price, priceUsd, priceLb }) => ({
          id,
          name,
          quantity,
          price,
          priceUsd,
          priceLb,
        })),
        totals: {
          USD: currency === "USD" ? total : getTotal("priceUsd", 2),
          LB: currency === "LB" ? total : getTotal("priceLb", 0),
        },
      };
    });
    return createOrder();
  }

  function getOrders(status = "completed") {
    return db.prepare(`
      SELECT o.id, o.total, o.currency, o.payment_method AS paymentMethod,
             o.status, o.created_at AS createdAt, u.username AS cashier,
             COUNT(oi.id) AS lineCount,
             GROUP_CONCAT(COALESCE(oi.product_name, p.name) || ' × ' || oi.quantity, ', ') AS items
      FROM orders o
      LEFT JOIN users u ON u.id = o.user_id
      LEFT JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN products p ON p.id = oi.product_id
      WHERE o.status = ?
      GROUP BY o.id
      ORDER BY o.id DESC
      LIMIT 250
    `).all(status);
  }

  function getArchivedOrders() {
    return getOrders("archived");
  }

  function archiveOrder(id) {
    if (!Number.isInteger(id) || id < 1) throw new Error("Invalid order.");
    const result = db.prepare("UPDATE orders SET status = 'archived' WHERE id = ? AND status = 'completed'").run(id);
    if (result.changes === 0) throw new Error("Completed order was not found.");
  }

  function deleteArchivedOrder(id) {
    if (!Number.isInteger(id) || id < 1) throw new Error("Invalid archived order.");
    const remove = db.transaction(() => {
      const order = db.prepare("SELECT id FROM orders WHERE id = ? AND status = 'archived'").get(id);
      if (!order) throw new Error("Archived order was not found.");
      db.prepare("DELETE FROM order_items WHERE order_id = ?").run(id);
      db.prepare("DELETE FROM orders WHERE id = ? AND status = 'archived'").run(id);
    });
    remove();
  }

  function getReports(query = {}) {
    const selectedDate = parseDateKey(query.date || dateKey(new Date()));
    const period = query.period || "day";
    if (!["day", "week", "month"].includes(period)) throw new Error("Choose a valid report period.");

    const sales = db.prepare(`
      SELECT currency, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
      FROM orders WHERE status = 'completed'
      GROUP BY currency
    `).all();
    const inventory = db.prepare(`
      SELECT COUNT(*) AS products,
             COALESCE(SUM(CASE WHEN stock_tracked = 1 THEN stock ELSE 0 END), 0) AS stock
      FROM products WHERE is_active = 1
    `).get();
    const today = db.prepare(`
      SELECT currency, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
      FROM orders
      WHERE status = 'completed' AND date(created_at, 'localtime') = date('now', 'localtime')
      GROUP BY currency
    `).all();
    const selectedDay = db.prepare(`
      SELECT currency, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
      FROM orders
      WHERE status = 'completed' AND date(created_at, 'localtime') = ?
      GROUP BY currency
    `).all(selectedDate);
    const items = db.prepare(`
      SELECT COALESCE(oi.product_id, 0) AS productId,
             COALESCE(oi.product_name, p.name, 'Deleted product') AS name,
             SUM(oi.quantity) AS quantity,
             COALESCE(SUM(CASE WHEN o.currency = 'USD' THEN oi.price * oi.quantity ELSE 0 END), 0) AS salesUsd,
             COALESCE(SUM(CASE WHEN o.currency = 'LB' THEN oi.price * oi.quantity ELSE 0 END), 0) AS salesLb
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN products p ON p.id = oi.product_id
      WHERE o.status = 'completed' AND date(o.created_at, 'localtime') = ?
      GROUP BY COALESCE(oi.product_id, oi.product_name, p.name, 'Deleted product'),
               COALESCE(oi.product_name, p.name, 'Deleted product')
      ORDER BY quantity DESC, name COLLATE NOCASE, productId
    `).all(selectedDate);

    const selected = localDateFromKey(selectedDate);
    let slots;
    if (period === "day") {
      slots = Array.from({ length: 7 }, (_, index) => {
        const date = addDays(selected, index - 6);
        return { key: dateKey(date), label: date.toLocaleDateString("en", { month: "short", day: "numeric" }), date };
      });
    } else if (period === "week") {
      const thisWeek = startOfWeek(selected);
      slots = Array.from({ length: 8 }, (_, index) => {
        const date = addDays(thisWeek, (index - 7) * 7);
        return { key: dateKey(date), label: date.toLocaleDateString("en", { month: "short", day: "numeric" }), date };
      });
    } else {
      slots = Array.from({ length: 12 }, (_, index) => {
        const date = new Date(selected.getFullYear(), selected.getMonth() + index - 11, 1);
        return { key: dateKey(date).slice(0, 7), label: date.toLocaleDateString("en", { month: "short", year: "2-digit" }), date };
      });
    }

    const rangeStart = dateKey(slots[0].date);
    const lastSlot = slots[slots.length - 1];
    const rangeEnd = dateKey(period === "day"
      ? addDays(selected, 1)
      : period === "week"
        ? addDays(lastSlot.date, 7)
        : new Date(lastSlot.date.getFullYear(), lastSlot.date.getMonth() + 1, 1));
    const dailyTotals = db.prepare(`
      SELECT date(created_at, 'localtime') AS saleDate, currency,
             COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
      FROM orders
      WHERE status = 'completed'
        AND date(created_at, 'localtime') >= ?
        AND date(created_at, 'localtime') < ?
      GROUP BY saleDate, currency
    `).all(rangeStart, rangeEnd);
    const points = slots.map((slot) => ({
      label: slot.label,
      date: slot.key,
      sales: { USD: 0, LB: 0 },
      orders: { USD: 0, LB: 0 },
    }));
    const pointByDate = new Map(points.map((point) => [point.date, point]));
    for (const row of dailyTotals) {
      const saleDate = localDateFromKey(row.saleDate);
      const key = period === "day"
        ? row.saleDate
        : period === "week"
          ? dateKey(startOfWeek(saleDate))
          : row.saleDate.slice(0, 7);
      const point = pointByDate.get(key);
      if (point) {
        point.sales[row.currency] = row.total;
        point.orders[row.currency] = row.orders;
      }
    }
    const summary = {
      date: selectedDate,
      orders: selectedDay.reduce((sum, entry) => sum + entry.orders, 0),
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      byCurrency: selectedDay,
      items: items.map((item) => ({
        id: item.productId,
        name: item.name,
        quantity: item.quantity,
        sales: { USD: item.salesUsd, LB: item.salesLb },
      })),
    };
    return { sales, today, inventory, summary, chart: { period, points } };
  }

  function setSetting(key, value) {
    const allowed = {
      currency: ["USD", "LB"],
      theme: ["light", "dark"],
      sound: ["true", "false"],
    };
    if (!allowed[key] || !allowed[key].includes(String(value))) throw new Error("Invalid setting.");
    writeSetting.run(key, String(value));
  }

  return {
    login,
    getSessionUser,
    registerCashier,
    registerAccount,
    listUsers,
    reviewCashier,
    deleteUser,
    changePassword,
    getProducts,
    getCategories,
    getCategoryRecords,
    saveCategory,
    deleteCategory,
    getUserPreferences,
    setUserPreference,
    saveProduct,
    deleteProduct,
    getDraft,
    saveDraft,
    checkout,
    getOrders,
    getArchivedOrders,
    archiveOrder,
    deleteArchivedOrder,
    getReports,
    getSettings,
    setSetting,
    setPrinterSettings,
  };
}

module.exports = { initializeDatabase, createStore };
