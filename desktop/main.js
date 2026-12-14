/**
 * Electron Main Process for AutoCare Pro
 * - Spawns bundled PyInstaller backend (main.exe) in production
 * - Waits for http://127.0.0.1:8000/health before showing the main desktop window
 * - Terminates the backend process tree cleanly on app exit (zero orphan processes)
 */

const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const HEALTH_URL = "http://127.0.0.1:8000/health";
const DEV_UI_URL = process.env.AUTOCARE_DEV_URL || "";

let mainWindow = null;
let backendProcess = null;

// Enforce single desktop instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function checkBackendHealth() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackend(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkBackendHealth()) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function resolveBackendCommand() {
  if (app.isPackaged) {
    const exePath = path.join(process.resourcesPath, "backend", "main.exe");
    return { command: exePath, args: [], cwd: path.dirname(exePath) };
  }

  // In local dev mode, prefer repo .venv Python if backend isn't already started externally
  const repoRoot = path.resolve(__dirname, "..");
  const venvPython = path.join(repoRoot, ".venv", "Scripts", "python.exe");
  const pyCmd = fs.existsSync(venvPython) ? venvPython : "python";
  return {
    command: pyCmd,
    args: ["-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
    cwd: repoRoot,
  };
}

async function ensureBackendRunning() {
  if (await checkBackendHealth()) {
    return true;
  }

  const { command, args, cwd } = resolveBackendCommand();
  if (app.isPackaged && !fs.existsSync(command)) {
    dialog.showErrorBox(
      "Backend Missing",
      `Could not locate bundled backend executable:\n${command}`
    );
    return false;
  }

  backendProcess = spawn(command, args, {
    cwd,
    windowsHide: true,
    stdio: "ignore",
  });

  backendProcess.on("exit", () => {
    backendProcess = null;
  });

  const healthy = await waitForBackend(30000);
  if (!healthy) {
    dialog.showErrorBox(
      "AutoCare Pro Startup Error",
      "The local backend service on port 8000 did not respond in time.\nCheck %APPDATA%\\AutoCarePro\\backend.log for details."
    );
  }
  return healthy;
}

function stopBackendCleanly() {
  if (!backendProcess || !backendProcess.pid) return;
  const pid = backendProcess.pid;
  backendProcess = null;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else {
      process.kill(pid, "SIGTERM");
    }
  } catch {
    // Process already exited
  }
}

function createMainWindow() {
  const iconCandidate = path.join(__dirname, "assets", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: "AutoCare Pro — Workshop Billing, GST & Inventory Suite",
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  // Open WhatsApp / GitHub external links in OS browser; allow blob: PDF previews in new window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  if (DEV_UI_URL) {
    mainWindow.loadURL(DEV_UI_URL);
  } else {
    const prodHtml = app.isPackaged
      ? path.join(process.resourcesPath, "frontend", "index.html")
      : path.resolve(__dirname, "..", "frontend", "dist", "index.html");
    mainWindow.loadFile(prodHtml);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  const ready = await ensureBackendRunning();
  if (!ready) {
    stopBackendCleanly();
    app.quit();
    return;
  }
  createMainWindow();
});

app.on("before-quit", () => {
  stopBackendCleanly();
});

app.on("window-all-closed", () => {
  stopBackendCleanly();
  if (process.platform !== "darwin") {
    app.quit();
  }
});