const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

let backendProcess = null;
let mainWindow = null;
let cachedUserProfile = null;
let userDataFilePath = null;

function resolveUserDataFile() {
  if (!app.isReady()) return null;
  if (!userDataFilePath) {
    userDataFilePath = path.join(app.getPath("userData"), "user-profile.json");
  }
  return userDataFilePath;
}

function loadProfileFromDisk() {
  const filePath = resolveUserDataFile();
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const payload = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(payload);
  } catch (err) {
    console.warn("Failed to load user profile:", err.message);
    return null;
  }
}

function persistProfileToDisk(profile) {
  const filePath = resolveUserDataFile();
  if (!filePath) return;
  try {
    if (profile) {
      fs.writeFileSync(filePath, JSON.stringify(profile, null, 2), "utf-8");
    } else if (fs.existsSync(filePath)) {
      fs.rmSync(filePath);
    }
  } catch (err) {
    console.warn("Failed to persist user profile:", err.message);
  }
}

function startBackendServer() {
  if (backendProcess) {
    console.log('Backend server already running, killing old instance...');
    killBackend();
  }

  const serverPath = path.join(__dirname, "backend", "server.js");
  console.log('Starting backend server:', serverPath);
  
  try {
    backendProcess = spawn("node", [serverPath], {
      stdio: "inherit",
      cwd: path.join(__dirname, "backend"),
      env: {
        ...process.env,
        ELECTRON_CHILD_PROCESS: '1'
      }
    });

    backendProcess.on("error", (err) => {
      console.error("Failed to start backend server:", err);
      // Try to restart if it failed to start
      setTimeout(startBackendServer, 3000);
    });

    backendProcess.on("exit", (code, signal) => {
      console.log(`Backend server exited with code ${code} (signal: ${signal})`);
      backendProcess = null;
      
      // If process died unexpectedly and app is still running, restart it
      if (code !== 0 && !app.isQuitting) {
        console.log('Backend crashed, restarting in 3 seconds...');
        setTimeout(startBackendServer, 3000);
      }
    });
  } catch (err) {
    console.error('Failed to spawn backend process:', err);
    // Try again in 3 seconds
    setTimeout(startBackendServer, 3000);
  }
}

function createWindow(initialPage) {
  const startPage = initialPage || (cachedUserProfile ? "index.html" : "onboarding.html");

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, "frontend", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'default',
    autoHideMenuBar: true
  });

  mainWindow.loadFile(path.join(__dirname, "frontend", startPage));
}

ipcMain.on('open-devtools', () => {
  const w = BrowserWindow.getAllWindows()[0];
  if (w) w.webContents.openDevTools({ mode: 'detach' });
});

ipcMain.on('user:get', (event) => {
  event.returnValue = cachedUserProfile;
});

ipcMain.on('user:save', (event, data) => {
  cachedUserProfile = data || null;
  persistProfileToDisk(cachedUserProfile);
  event.returnValue = true;
});

ipcMain.on('user:delete', (event) => {
  cachedUserProfile = null;
  persistProfileToDisk(null);
  event.returnValue = true;
});

app.whenReady().then(() => {
  resolveUserDataFile();
  cachedUserProfile = loadProfileFromDisk();

  startBackendServer();

  setTimeout(() => {
    createWindow();
  }, 1000);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

function killBackend() {
  if (!backendProcess) return;
  
  try {
    // On Windows, we need to kill the entire process tree
    if (process.platform === 'win32') {
      const taskkill = require('child_process').spawn('taskkill', ['/pid', backendProcess.pid, '/T', '/F']);
      taskkill.on('error', (err) => {
        console.error('Error running taskkill:', err);
      });
      taskkill.on('exit', (code) => {
        if (code !== 0) {
          console.error('taskkill failed with code:', code);
          // Try direct kill as fallback
          try {
            process.kill(backendProcess.pid, 'SIGKILL');
          } catch (killErr) {
            console.error('Failed to force kill backend:', killErr);
          }
        }
      });
    } else {
      backendProcess.kill('SIGTERM');
      // Set up SIGKILL fallback after grace period
      setTimeout(() => {
        try {
          if (backendProcess) {
            process.kill(backendProcess.pid, 'SIGKILL');
          }
        } catch (err) {
          console.error('Failed to force kill backend:', err);
        }
      }, 5000);
    }
    backendProcess = null;
  } catch (err) {
    console.error('Error killing backend:', err);
    // Try force kill as last resort
    try {
      if (backendProcess) {
        process.kill(backendProcess.pid, 'SIGKILL');
        backendProcess = null;
      }
    } catch (killErr) {
      console.error('Failed to force kill backend:', killErr);
    }
  }
}

// Kill backend when all windows are closed
app.on("window-all-closed", () => {
  try {
    killBackend();
    if (process.platform !== "darwin") {
      app.quit();
    }
  } catch (err) {
    console.error('Error in window-all-closed handler:', err);
    app.quit();
  }
});

// Set flag and ensure cleanup before quit
app.on("before-quit", (event) => {
  try {
    // Set quitting flag to prevent auto-restart
    app.isQuitting = true;
    
    // If backend is still shutting down, prevent quit
    if (backendProcess) {
      event.preventDefault();
      killBackend();
      // Try quitting again after a short delay
      setTimeout(() => app.quit(), 500);
    }
  } catch (err) {
    console.error('Error in before-quit handler:', err);
    // Force quit if cleanup fails
    process.exit(1);
  }
});

// Also handle the case where the main process is killed
process.on('exit', () => {
  killBackend();
});

// Handle Ctrl+C and other termination signals
process.on('SIGINT', () => {
  try {
    console.log('Received SIGINT, closing...');
    app.quit();
  } catch (err) {
    console.error('Error handling SIGINT:', err);
    process.exit(1);
  }
});

process.on('SIGTERM', () => {
  try {
    console.log('Received SIGTERM, closing...');
    app.quit();
  } catch (err) {
    console.error('Error handling SIGTERM:', err);
    process.exit(1);
  }
});
