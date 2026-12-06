// Wireflow desktop: an Electron shell around the same Next.js app.
//
// Packaged, it starts the Next.js standalone server (built by `npm run build`,
// assembled by scripts/prepare-desktop.mjs) in an Electron utility process on
// 127.0.0.1 and opens the /app editor in a window. The editor keeps its data in
// the browser's storage, which is per origin, so the port is FIXED: a different
// port every launch would show an empty editor every launch.
//
// Development: run `npm run dev`, then `npm run desktop:dev`, which sets
// WIREFLOW_DEV_URL and loads the dev server instead of starting one.
import { app, BrowserWindow, dialog, session, shell, utilityProcess } from "electron";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const HOST = "127.0.0.1";
const PORT = Number(process.env.WIREFLOW_PORT) || 47615;
const DEV_URL = process.env.WIREFLOW_DEV_URL?.replace(/\/+$/, "");

let server = null;
let mainWindow = null;

// One running copy: a second one would fight over the port and the storage.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(start);
}

function serverDir() {
  // Packaged: resources/server (electron-builder extraResources).
  // Unpackaged `npm run desktop`: dist/desktop-server.
  return app.isPackaged
    ? path.join(process.resourcesPath, "server")
    : path.join(here, "..", "dist", "desktop-server");
}

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(true);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitFor(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await ping(url)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function startServer() {
  const dir = serverDir();
  const entry = path.join(dir, "server.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`The app server is missing (${entry}). Run "npm run desktop:build" first.`);
  }
  const base = `http://${HOST}:${PORT}`;
  if (await ping(base)) {
    throw new Error(`Port ${PORT} is already in use by another program. Close it, or set WIREFLOW_PORT.`);
  }
  server = utilityProcess.fork(entry, [], {
    cwd: dir,
    serviceName: "Wireflow server",
    stdio: "pipe",
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(PORT),
      HOSTNAME: HOST,
    },
  });
  server.stdout?.on("data", (d) => process.stdout.write(`[server] ${d}`));
  server.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
  server.on("exit", (code) => {
    server = null;
    if (!app.isQuitting) {
      dialog.showErrorBox("Wireflow", `The app server stopped unexpectedly (exit code ${code}).`);
      app.quit();
    }
  });
  if (!(await waitFor(base, 30_000))) throw new Error("The app server did not start within 30 seconds.");
  return base;
}

function createWindow(base) {
  const origin = new URL(base).origin;
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    title: "Wireflow",
    icon: path.join(DEV_URL ? path.join(here, "..") : serverDir(), "public", "icon-512.png"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => (mainWindow = null));

  // Pages of the app stay in the window; every other link opens in the browser.
  const isInternal = (url) => {
    try {
      return new URL(url).origin === origin;
    } catch {
      return false;
    }
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: "allow" };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });

  mainWindow.loadURL(`${base}/app`);
}

async function start() {
  try {
    // The web app's offline worker (public/sw.js) would keep showing the build
    // it cached until the user accepts an update; the desktop app always has
    // its own server, so drop the worker and its cache on every launch. The
    // diagram (localStorage) and the gallery (IndexedDB) are not touched.
    await session.defaultSession.clearStorageData({ storages: ["serviceworkers", "cachestorage"] });
    const base = DEV_URL ?? (await startServer());
    createWindow(base);
  } catch (err) {
    dialog.showErrorBox("Wireflow could not start", String(err?.message ?? err));
    app.quit();
    return;
  }
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(DEV_URL ?? `http://${HOST}:${PORT}`);
  });
}

app.on("before-quit", () => {
  app.isQuitting = true;
  server?.kill();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
