const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isDesktop: true,
  checkForUpdates: () => ipcRenderer.invoke("app:checkForUpdates"),
  installUpdate: () => ipcRenderer.invoke("app:installUpdate"),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("app:updateStatus", listener);
    return () => ipcRenderer.removeListener("app:updateStatus", listener);
  },
  login: (credentials) => ipcRenderer.invoke("auth:login", credentials),
  restoreSession: () => ipcRenderer.invoke("auth:restoreSession"),
  registerCashier: (data) => ipcRenderer.invoke("auth:registerCashier", data),
  registerAccount: (data) => ipcRenderer.invoke("auth:registerAccount", data),
  logout: () => ipcRenderer.invoke("auth:logout"),
  changePassword: (data) => ipcRenderer.invoke("auth:changePassword", data),
  loadData: () => ipcRenderer.invoke("app:load"),
  saveDraft: (draft) => ipcRenderer.invoke("app:saveDraft", draft),
  checkout: (order) => ipcRenderer.invoke("orders:checkout", order),
  archiveOrder: (id) => ipcRenderer.invoke("orders:archive", id),
  deleteArchivedOrder: (id) => ipcRenderer.invoke("orders:deleteArchived", id),
  getReports: (query) => ipcRenderer.invoke("reports:get", query),
  setSetting: (setting) => ipcRenderer.invoke("settings:set", setting),
  setPrinterSettings: (settings) => ipcRenderer.invoke("settings:printer:set", settings),
  setLocalPrinterSettings: (settings) => ipcRenderer.invoke("settings:printer:setLocal", settings),
  getLocalPrinterSettings: () => ipcRenderer.invoke("settings:printer:getLocal"),
  getPrinters: () => ipcRenderer.invoke("printer:list"),
  testPrinter: (settings) => ipcRenderer.invoke("printer:test", settings),
  printReceipt: (receipt, settings) => ipcRenderer.invoke("printer:printReceipt", { receipt, settings }),
  setUserPreference: (preference) => ipcRenderer.invoke("preferences:set", preference),
  saveProduct: (product) => ipcRenderer.invoke("products:save", product),
  deleteProduct: (id) => ipcRenderer.invoke("products:delete", id),
  saveCategory: (category) => ipcRenderer.invoke("categories:save", category),
  deleteCategory: (id) => ipcRenderer.invoke("categories:delete", id),
  selectProductImage: (options) => ipcRenderer.invoke("products:selectImage", options),
  reviewCashier: (review) => ipcRenderer.invoke("team:reviewCashier", review),
  deleteUser: (id) => ipcRenderer.invoke("team:deleteUser", id),
});
