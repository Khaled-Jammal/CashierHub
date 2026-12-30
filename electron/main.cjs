const { app, BrowserWindow, dialog, ipcMain, protocol } = require("electron");
const { autoUpdater } = require("electron-updater");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { initializeDatabase, createStore } = require("./database.cjs");

protocol.registerSchemesAsPrivileged([
  { scheme: "cashierhub-image", privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true } },
]);

let database;
let store;
const sessions = new Map();
let sessionFilePath;
let mainWindow;
let updateDownloaded = false;
let downloadedVersion;
let updateCheckPromise;

function sendUpdateStatus(status) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("app:updateStatus", status);
  }
}

function checkForUpdates() {
  if (!app.isPackaged) return Promise.resolve({ state: "latest", version: app.getVersion(), message: "The development build is running." });
  if (updateDownloaded) return Promise.resolve({ state: "downloaded", version: downloadedVersion });
  if (updateCheckPromise) return updateCheckPromise;

  updateCheckPromise = autoUpdater.checkForUpdates()
    .then((result) => updateDownloaded
      ? { state: "downloaded", version: downloadedVersion }
      : result?.isUpdateAvailable
        ? { state: "available", version: result.updateInfo.version }
        : { state: "latest", version: result?.updateInfo?.version || app.getVersion() })
    .catch((error) => {
      const rawMessage = error.message || "Could not check for updates.";
      const message = /no published versions on github/i.test(rawMessage)
        ? "No CashierHub release is published on GitHub yet. Try again after a release is available."
        : rawMessage;
      sendUpdateStatus({ state: "error", message });
      return { state: "error", message };
    })
    .finally(() => {
      updateCheckPromise = undefined;
    });

  return updateCheckPromise;
}

function configureAutoUpdates() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("checking-for-update", () => sendUpdateStatus({ state: "checking" }));
  autoUpdater.on("update-available", (info) => {
    sendUpdateStatus({ state: "available", version: info.version });
  });
  autoUpdater.on("update-not-available", (info) => {
    sendUpdateStatus({ state: "latest", version: info.version });
  });
  autoUpdater.on("download-progress", (progress) => {
    sendUpdateStatus({ state: "downloading", percent: Math.round(progress.percent) });
  });
  autoUpdater.on("update-downloaded", (info) => {
    updateDownloaded = true;
    downloadedVersion = info.version;
    sendUpdateStatus({ state: "downloaded", version: info.version });
  });
  autoUpdater.on("error", (error) => {
    sendUpdateStatus({ state: "error", message: error.message || "Could not check for updates." });
  });

  const check = () => checkForUpdates();
  setTimeout(check, 12_000);
  setInterval(check, 5 * 60 * 1000);
}

function readPersistedSession() {
  if (!sessionFilePath) return null;
  try {
    return JSON.parse(fs.readFileSync(sessionFilePath, "utf8"));
  } catch {
    return null;
  }
}

function writePersistedSession(session) {
  if (!sessionFilePath) return;
  fs.writeFileSync(sessionFilePath, JSON.stringify(session), "utf8");
}

function clearPersistedSession() {
  if (!sessionFilePath) return;
  try {
    fs.unlinkSync(sessionFilePath);
  } catch {
    // The session file may already be absent.
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatReceiptMoney(value, currency) {
  if (value == null) return "Price not set";
  const digits = currency === "USD" ? 2 : 0;
  const amount = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return currency === "USD" ? `$${amount}` : `LB ${amount}`;
}

function getReceiptDate(value) {
  const valueString = String(value);
  const normalized = valueString.includes("T") ? valueString : valueString.replace(" ", "T");
  const date = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(normalized) ? normalized : `${normalized}Z`);
  return Number.isNaN(date.getTime()) ? valueString : date.toLocaleString();
}

function createReceiptHtml(receipt, settings, isTest = false) {
  const footerText = (value) => escapeHtml(value.replace(/\{company\}/g, settings.companyName));
  const paymentMethod = receipt.paymentMethod === "Card" ? "Credit" : receipt.paymentMethod;
  const details = [
    settings.showDate && `<div class="detail"><span>Date</span><strong>${escapeHtml(getReceiptDate(receipt.createdAt || new Date().toISOString()))}</strong></div>`,
    settings.showOrderId && `<div class="detail"><span>Receipt ID</span><strong>#${escapeHtml(receipt.id)}</strong></div>`,
    settings.showCashier && receipt.cashier && `<div class="detail"><span>Cashier</span><strong>${escapeHtml(receipt.cashier)}</strong></div>`,
    settings.showPaymentMethod && `<div class="detail"><span>Payment</span><strong>${escapeHtml(paymentMethod)}</strong></div>`,
  ].filter(Boolean).join("");
  const items = settings.showItems ? (receipt.items || []).map((item) => `
    <div class="item">
      <div class="item-name">${escapeHtml(item.name)} × ${escapeHtml(item.quantity)}</div>
      <div class="item-total">${escapeHtml(formatReceiptMoney(item.price * item.quantity, receipt.currency))}</div>
    </div>
  `).join("") : "";
  const totals = [
    settings.showTotalLb && receipt.totals?.LB != null && `<div class="total"><span>Total in LB</span><strong>${escapeHtml(formatReceiptMoney(receipt.totals.LB, "LB"))}</strong></div>`,
    settings.showTotalUsd && receipt.totals?.USD != null && `<div class="total"><span>Total in USD</span><strong>${escapeHtml(formatReceiptMoney(receipt.totals.USD, "USD"))}</strong></div>`,
  ].filter(Boolean).join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  @page { size: ${settings.paperWidth} auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body { width: calc(${settings.paperWidth} - 6mm); margin: 0 auto; color: #111; font: 12px Arial, sans-serif; }
  header, footer { text-align: center; }
  h1 { margin: 0 0 8px; font-size: 19px; overflow-wrap: anywhere; }
  .test-label { margin-bottom: 8px; font-weight: bold; }
  .detail, .item, .total { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; }
  .detail span, .item-name, .total span { overflow-wrap: anywhere; }
  .detail strong, .item-total, .total strong { text-align: right; }
  .items, .totals { border-top: 1px dashed #555; margin-top: 6px; padding-top: 6px; }
  .item { align-items: flex-start; }
  .item-name { flex: 1; }
  .item-total { white-space: nowrap; }
  .totals { border-bottom: 1px dashed #555; padding-bottom: 6px; }
  footer { margin-top: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  .muted { color: #555; font-size: 10px; }
</style></head><body>
  <header>${isTest ? '<div class="test-label">TEST RECEIPT</div>' : ""}<h1>${escapeHtml(settings.companyName)}</h1></header>
  ${details ? `<section>${details}</section>` : ""}
  ${items ? `<section class="items">${items}</section>` : ""}
  ${totals ? `<section class="totals">${totals}</section>` : ""}
  <footer><div>${footerText(settings.footerLine1)}</div><div class="muted">${footerText(settings.footerLine2)}</div></footer>
</body></html>`;
}

async function getPrinters(webContents) {
  return (await webContents.getPrintersAsync()).map(({ name, displayName, isDefault, status }) => ({
    name,
    displayName,
    isDefault,
    status,
  }));
}

async function printReceipt(webContents, receipt, settings, isTest = false) {
  if (!settings.printerName) throw new Error("Choose a printer in Printer settings first.");
  const printers = await getPrinters(webContents);
  if (!printers.some((printer) => printer.name === settings.printerName)) {
    throw new Error("The selected printer is not available. Reconnect it or choose another printer.");
  }

  const printWindow = new BrowserWindow({
    show: false,
    width: 400,
    height: 700,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(createReceiptHtml(receipt, settings, isTest))}`);
    await new Promise((resolve, reject) => {
      printWindow.webContents.print({
        silent: true,
        deviceName: settings.printerName,
        printBackground: true,
      }, (success, failureReason) => {
        if (success) resolve();
        else reject(new Error(failureReason || "The printer could not print the receipt."));
      });
    });
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
  }
}

function getSession(event) {
  const session = sessions.get(event.sender.id);
  if (!session) throw new Error("Please sign in again.");
  return session;
}

function requireAdmin(event) {
  const session = getSession(event);
  if (session.role !== "admin") throw new Error("Administrator access is required.");
  return session;
}

function registerHandlers() {
  ipcMain.handle("app:checkForUpdates", async () => {
    return checkForUpdates();
  });
  ipcMain.handle("app:installUpdate", () => {
    if (!updateDownloaded) return { ok: false, message: "The update is still downloading. Please try again shortly." };
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  });
  ipcMain.handle("auth:login", (event, credentials) => {
    const result = store.login(credentials?.username, credentials?.password);
    if (result.ok) {
      sessions.set(event.sender.id, result.user);
      writePersistedSession(result.user);
    }
    return result;
  });
  ipcMain.handle("auth:restoreSession", (event) => {
    const persisted = readPersistedSession();
    if (!persisted?.id) return { ok: false };
    const restored = store.getSessionUser(persisted.id);
    if (!restored) {
      clearPersistedSession();
      return { ok: false };
    }
    sessions.set(event.sender.id, restored);
    return { ok: true, user: restored };
  });
  ipcMain.handle("auth:registerCashier", (_event, data) => store.registerCashier(data?.username, data?.password));
  ipcMain.handle("auth:registerAccount", (_event, data) => store.registerAccount(
    data?.username,
    data?.password,
    data?.accountType,
    data?.companyName,
  ));
  ipcMain.handle("auth:logout", (event) => {
    sessions.delete(event.sender.id);
    clearPersistedSession();
  });
  ipcMain.handle("auth:changePassword", (event, data) => {
    const session = getSession(event);
    store.changePassword(session.id, data?.currentPassword, data?.newPassword);
    sessions.set(event.sender.id, { ...session, mustChangePassword: false });
    return { ok: true };
  });
  ipcMain.handle("app:load", (event) => {
    const session = getSession(event);
    const result = {
      user: session,
      products: store.getProducts(),
      categories: store.getCategories(),
      categoryRecords: store.getCategoryRecords(),
      settings: store.getSettings(),
      preferences: store.getUserPreferences(session.id),
      draft: store.getDraft(session.id),
      orders: store.getOrders(),
      archivedOrders: store.getArchivedOrders(),
    };
    if (session.role === "admin") {
      result.users = store.listUsers();
      result.reports = store.getReports();
    }
    return result;
  });
  ipcMain.handle("app:saveDraft", (event, draft) => {
    const session = getSession(event);
    store.saveDraft({ ...draft, userId: session.id });
  });
  ipcMain.handle("orders:checkout", async (event, order) => {
    const session = getSession(event);
    const receipt = store.checkout({ ...order, userId: session.id });
    let printError;
    const printerSettings = store.getSettings().printer;
    if (printerSettings.enabled) {
      try {
        await printReceipt(event.sender, receipt, printerSettings);
      } catch (error) {
        console.error(`Could not print receipt for order #${receipt.id}:`, error);
        printError = error.message || "The receipt could not be printed.";
      }
    }
    return {
      receipt,
      printError,
      orders: store.getOrders(),
      products: store.getProducts(),
      reports: session.role === "admin" ? store.getReports() : undefined,
    };
  });
  ipcMain.handle("orders:archive", (event, id) => {
    const session = getSession(event);
    store.archiveOrder(id);
    return {
      orders: store.getOrders(),
      archivedOrders: store.getArchivedOrders(),
      reports: session.role === "admin" ? store.getReports() : undefined,
    };
  });
  ipcMain.handle("orders:deleteArchived", (event, id) => {
    requireAdmin(event);
    store.deleteArchivedOrder(id);
    return {
      orders: store.getOrders(),
      archivedOrders: store.getArchivedOrders(),
      reports: store.getReports(),
    };
  });
  ipcMain.handle("reports:get", (event, query) => {
    requireAdmin(event);
    return store.getReports(query || {});
  });
  ipcMain.handle("settings:set", (event, setting) => {
    getSession(event);
    store.setSetting(setting?.key, setting?.value);
    return store.getSettings();
  });
  ipcMain.handle("settings:printer:set", (event, settings) => {
    requireAdmin(event);
    return store.setPrinterSettings(settings);
  });
  ipcMain.handle("settings:printer:setLocal", (_event, settings) => store.setPrinterSettings(settings));
  ipcMain.handle("settings:printer:getLocal", () => store.getSettings().printer);
  ipcMain.handle("printer:list", (event) => {
    return getPrinters(event.sender);
  });
  ipcMain.handle("printer:test", async (event, printerSettings) => {
    const now = new Date().toISOString();
    await printReceipt(event.sender, {
      id: "TEST",
      cashier: "CashierHub",
      createdAt: now,
      currency: "USD",
      paymentMethod: "Cash",
      items: [{ name: "Sample item", quantity: 1, price: 1.5 }],
      totals: { USD: 1.5, LB: 150000 },
    }, printerSettings, true);
    return { ok: true };
  });
  ipcMain.handle("printer:printReceipt", async (event, payload) => {
    if (!payload?.receipt || !payload?.settings) throw new Error("Receipt details are required.");
    await printReceipt(event.sender, payload.receipt, payload.settings);
    return { ok: true };
  });
  ipcMain.handle("preferences:set", (event, preference) => {
    const session = getSession(event);
    return store.setUserPreference(session.id, preference?.key, preference?.value);
  });
  ipcMain.handle("products:save", (event, product) => {
    requireAdmin(event);
    const id = store.saveProduct(product);
    return {
      id,
      products: store.getProducts(),
      categories: store.getCategories(),
      categoryRecords: store.getCategoryRecords(),
      reports: store.getReports(),
    };
  });
  ipcMain.handle("products:delete", (event, id) => {
    requireAdmin(event);
    store.deleteProduct(id);
    return { products: store.getProducts(), reports: store.getReports() };
  });
  ipcMain.handle("products:selectImage", async (event, options) => {
    if (!options?.cloud) requireAdmin(event);
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Choose a product image",
      properties: ["openFile"],
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const sourcePath = result.filePaths[0];
    const extension = path.extname(sourcePath).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension)) {
      throw new Error("Choose a PNG, JPG, WEBP, or GIF image.");
    }
    if (fs.statSync(sourcePath).size > 10 * 1024 * 1024) {
      throw new Error("Product images must be 10 MB or smaller.");
    }
    if (options?.cloud) {
      const mimeType = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" }[extension];
      return `data:${mimeType};base64,${fs.readFileSync(sourcePath).toString("base64")}`;
    }
    const imageFolder = path.join(app.getPath("userData"), "products");
    fs.mkdirSync(imageFolder, { recursive: true });
    const destination = path.join(imageFolder, `${crypto.randomBytes(16).toString("hex")}${extension}`);
    fs.copyFileSync(sourcePath, destination);
    return `cashierhub-image://local/${encodeURIComponent(destination)}`;
  });
  ipcMain.handle("team:reviewCashier", (event, review) => {
    requireAdmin(event);
    store.reviewCashier(review?.id, review?.decision, review?.subscriptionStart, review?.subscriptionEnd);
    return store.listUsers();
  });
  ipcMain.handle("team:deleteUser", (event, id) => {
    requireAdmin(event);
    store.deleteUser(id);
    return store.listUsers();
  });
  ipcMain.handle("categories:save", (event, category) => {
    requireAdmin(event);
    const id = store.saveCategory(category || {});
    return {
      id,
      categories: store.getCategories(),
      categoryRecords: store.getCategoryRecords(),
      products: store.getProducts(),
    };
  });
  ipcMain.handle("categories:delete", (event, id) => {
    requireAdmin(event);
    store.deleteCategory(id);
    return {
      categories: store.getCategories(),
      categoryRecords: store.getCategoryRecords(),
      products: store.getProducts(),
    };
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 650,
    icon: path.join(__dirname, "../build/icon.ico"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  } else {
    win.loadURL("http://127.0.0.1:5173");
  }
}

app.whenReady().then(() => {
  protocol.handle("cashierhub-image", async (request) => {
    const requestUrl = new URL(request.url);
    if (requestUrl.hostname !== "local") return new Response("Not found", { status: 404 });
    const filePath = decodeURIComponent(requestUrl.pathname.slice(1));
    if (!filePath || !fs.existsSync(filePath)) return new Response("Not found", { status: 404 });
    const extension = path.extname(filePath).toLowerCase();
    const contentTypes = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    };
    return new Response(await fs.promises.readFile(filePath), {
      headers: { "Content-Type": contentTypes[extension] || "application/octet-stream" },
    });
  });
  database = initializeDatabase(app.getPath("userData"));
  store = createStore(database);
  sessionFilePath = path.join(app.getPath("userData"), "session.json");
  registerHandlers();
  createWindow();
  configureAutoUpdates();
});

app.on("before-quit", () => {
  sessions.clear();
  if (database) {
    database.close();
    database = null;
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
