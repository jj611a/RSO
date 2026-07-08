const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

// Disable GPU caching to prevent 'Access is denied (0x5)' disk cache errors on Windows
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('disable-software-rasterizer');

function createWindow() {
  mainWindow = new BrowserWindow({

    width: 1200,
    height: 800,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });


  mainWindow.loadFile('index.html');
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  createWindow();

  // Run initial update validation check on launch
  setTimeout(() => {
    runStartupUpdateCheck();
    // Poll for updates every 10 seconds in the background
    setInterval(runStartupUpdateCheck, 10000);
  }, 3000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

function runStartupUpdateCheck() {
  const cfgPath = path.join(app.getPath('userData'), 'updater-config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (cfg.owner && cfg.repo) {
        const feedOptions = {
          provider: 'github',
          owner: cfg.owner,
          repo: cfg.repo
        };
        if (cfg.token) {
          feedOptions.token = cfg.token;
        }
        autoUpdater.setFeedURL(feedOptions);
        autoUpdater.checkForUpdates();
      }
    } catch (e) {
      console.error('Failed to run update check:', e);
    }
  }
}



app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handler to load the primary/current review-iq-Kirkuk.csv if it exists
ipcMain.handle('load-active-csv', async () => {
  const filePath = path.join(app.getPath('userData'), 'review-iq-Kirkuk.csv');
  if (fs.existsSync(filePath)) {
    try {
      const data = fs.readFileSync(filePath, 'utf-8');
      return { success: true, data, filename: 'review-iq-Kirkuk.csv' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
  return { success: false, error: 'No active review-iq-Kirkuk.csv found. Please import one.' };
});

// IPC Handler to select and import a new CSV file
ipcMain.handle('import-new-csv', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'CSV Files', extensions: ['csv'] }]
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const selectedPath = result.filePaths[0];
  const activePath = path.join(app.getPath('userData'), 'review-iq-Kirkuk.csv');
  const archiveDir = path.join(app.getPath('userData'), 'archive');


  try {
    const newData = fs.readFileSync(selectedPath, 'utf-8');

    // 1. If an active file already exists, let's archive it
    if (fs.existsSync(activePath)) {
      const oldData = fs.readFileSync(activePath, 'utf-8');
      const dateRange = parseDatesFromCSV(oldData);
      
      if (!fs.existsSync(archiveDir)) {
        fs.mkdirSync(archiveDir, { recursive: true });
      }

      const archiveFileName = `archive-${dateRange.first || 'unknown'}-to-${dateRange.final || 'unknown'}.csv`;
      const archivePath = path.join(archiveDir, archiveFileName);
      fs.writeFileSync(archivePath, oldData, 'utf-8');
    }

    // 2. Write new CSV data as the active review-iq-Kirkuk.csv file
    fs.writeFileSync(activePath, newData, 'utf-8');
    return { success: true, data: newData, filename: path.basename(selectedPath) };

  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Helper to extract first and final planned start dates for naming the archive
function parseDatesFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length <= 1) return { first: null, final: null };

  // Parse header to find planned start date column
  const header = parseCSVLine(lines[0]);
  const dateIdx = header.indexOf('planned start date');
  if (dateIdx === -1) return { first: null, final: null };

  let dates = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseCSVLine(lines[i]);
    if (row[dateIdx]) {
      dates.push(row[dateIdx].trim());
    }
  }

  if (dates.length === 0) return { first: null, final: null };

  // Sort dates (YYYY-MM-DD format works with simple string sorting)
  dates.sort();
  return {
    first: dates[0],
    final: dates[dates.length - 1]
  };
}

// Simple CSV parser supporting quotes
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result.map(s => s.replace(/^"|"$/g, '').trim());
}

// ==========================================
// AUTO-UPDATER & DEVELOPER GH INTEGRATION
// ==========================================
const { autoUpdater } = require('electron-updater');

// Configure autoUpdater
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

// Custom release update settings (stored in user config folder)
function getUpdaterConfigPath() {
  return path.join(app.getPath('userData'), 'updater-config.json');
}

function loadUpdaterConfig() {
  const cfgPath = getUpdaterConfigPath();
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    } catch (e) {
      return {};
    }
  }
  return {};
}

// IPC Handle to get active updater configuration
ipcMain.handle('get-updater-config', async () => {
  const cfg = loadUpdaterConfig();
  return {
    owner: cfg.owner || 'developer-github-username',
    repo: cfg.repo || 'ridershift-organizer',
    currentVersion: app.getVersion()
  };
});

// IPC Handle to save updater configurations
ipcMain.handle('save-updater-config', async (event, config) => {
  try {
    const cfgPath = getUpdaterConfigPath();
    fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2), 'utf-8');
    
    // Apply configurations dynamically to updater provider
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: config.owner,
      repo: config.repo
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// IPC Handle to check for releases updates on Github
ipcMain.handle('check-for-updates', async () => {
  const cfg = loadUpdaterConfig();
  if (cfg.owner && cfg.repo) {
    const feedOptions = {
      provider: 'github',
      owner: cfg.owner,
      repo: cfg.repo
    };
    if (cfg.token) {
      feedOptions.token = cfg.token;
    }
    try {
      autoUpdater.setFeedURL(feedOptions);
    } catch (e) {
      console.warn('feedURL already set or failed:', e.message);
    }
  }
  
  try {
    const checkResult = await autoUpdater.checkForUpdates();
    return { success: true, updateInfo: checkResult ? checkResult.updateInfo : null };
  } catch (err) {
    return { success: false, error: err.message };
  }
});


// IPC Handle to trigger update download
ipcMain.handle('download-update', async () => {
  try {
    // Explicitly start download process
    const downloadPromise = autoUpdater.downloadUpdate();
    await downloadPromise;
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});


// IPC Handle to run the new installer version and exit app
ipcMain.handle('install-update', async () => {
  autoUpdater.quitAndInstall(false, true);
  return { success: true };
});

// Send update status events to Renderer process
autoUpdater.on('checking-for-update', () => {
  if (mainWindow) mainWindow.webContents.send('update-status', { status: 'checking', text: 'Checking for updates...' });
});

autoUpdater.on('update-available', (info) => {
  if (mainWindow) mainWindow.webContents.send('update-status', { status: 'available', text: `Version ${info.version} available.`, info });
});

autoUpdater.on('update-not-available', (info) => {
  if (mainWindow) mainWindow.webContents.send('update-status', { status: 'not-available', text: 'App is up to date.', info });
});

autoUpdater.on('download-progress', (progressObj) => {
  if (mainWindow) mainWindow.webContents.send('update-status', { 
    status: 'downloading', 
    text: `Downloading update... ${Math.round(progressObj.percent)}%`, 
    percent: progressObj.percent 
  });
});

autoUpdater.on('update-downloaded', (info) => {
  if (mainWindow) mainWindow.webContents.send('update-status', { status: 'downloaded', text: 'Update downloaded. Ready to install!', info });
});

autoUpdater.on('error', (err) => {
  if (mainWindow) mainWindow.webContents.send('update-status', { status: 'error', text: `Error updating: ${err.message}` });
});

