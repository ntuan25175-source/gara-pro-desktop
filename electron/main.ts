import { app, BrowserWindow, ipcMain, dialog, shell, Menu } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import https from 'https';
import { spawn } from 'child_process';
import { openDatabase, getDbPath, persistSync, reloadFromFile } from './db';
import * as services from './services';
import { seedIfEmpty } from './seed';

let mainWindow: BrowserWindow | null = null;
let printWindow: BrowserWindow | null = null;

function resolveDataDir() {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableDir) return path.join(portableDir, 'GaraPro_Data');
  if (!app.isPackaged) return path.join(process.cwd(), 'data');
  return path.join(app.getPath('userData'), 'GaraPro_Data');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    title: 'GaraPro - Phần mềm quản lý Gara ô tô',
    backgroundColor: '#f8fafc',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize();
    mainWindow?.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (printWindow && !printWindow.isDestroyed()) printWindow.destroy();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') mainWindow?.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.key === 'F5') mainWindow?.webContents.reload();
  });
}

// ------------------------------------------------------------
// Pre-warmed reusable hidden Print Window (instant Print / PDF)
// ------------------------------------------------------------

function getOrCreatePrintWindow() {
  if (!printWindow || printWindow.isDestroyed()) {
    printWindow = new BrowserWindow({
      show: false,
      width: 794,
      height: 1123,
      webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false }
    });
  }
  return printWindow;
}

async function loadHtmlIntoPrintWindow(html: string) {
  const win = getOrCreatePrintWindow();
  const tmp = path.join(os.tmpdir(), 'garapro-print-buffer.html');
  await fs.promises.writeFile(tmp, html, 'utf8');
  await win.loadFile(tmp);
  if (html.includes('data:image/')) {
    await new Promise((r) => setTimeout(r, 80));
  }
  return win;
}

ipcMain.handle('print:html', async (_e, html: string, options: any = {}) => {
  const win = await loadHtmlIntoPrintWindow(html);
  return new Promise((resolve) => {
    win.webContents.print(
      { silent: false, printBackground: true, landscape: !!options.landscape, pageSize: 'A4' },
      (success, reason) => resolve({ success, reason })
    );
  });
});

ipcMain.handle('print:pdf', async (_e, html: string, options: any = {}) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow!, {
    title: 'Lưu file PDF',
    defaultPath: path.join(app.getPath('documents'), options.fileName || 'GaraPro.pdf'),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return { success: false, canceled: true };
  const win = await loadHtmlIntoPrintWindow(html);
  const data = await win.webContents.printToPDF({
    printBackground: true,
    landscape: !!options.landscape,
    pageSize: 'A4',
    margins: { marginType: 'none' }
  });
  await fs.promises.writeFile(filePath, data);
  if (options.openAfter !== false) shell.openPath(filePath);
  return { success: true, filePath };
});

// ------------------------------------------------------------
// Files
// ------------------------------------------------------------

ipcMain.handle('file:saveBinary', async (_e, defaultName: string, data: Uint8Array, filters: any[]) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow!, {
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: filters || [{ name: 'Excel', extensions: ['xlsx'] }]
  });
  if (canceled || !filePath) return { success: false, canceled: true };
  await fs.promises.writeFile(filePath, Buffer.from(data));
  shell.openPath(filePath);
  return { success: true, filePath };
});

ipcMain.handle('file:saveText', async (_e, defaultName: string, text: string, filters: any[]) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow!, {
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: filters || [{ name: 'HTML', extensions: ['html'] }]
  });
  if (canceled || !filePath) return { success: false, canceled: true };
  await fs.promises.writeFile(filePath, text, 'utf8');
  return { success: true, filePath };
});

// ------------------------------------------------------------
// Backup / restore
// ------------------------------------------------------------

ipcMain.handle('db:info', async () => ({ path: getDbPath(), dir: path.dirname(getDbPath()), version: app.getVersion() }));

ipcMain.handle('db:openFolder', async () => {
  shell.openPath(path.dirname(getDbPath()));
  return true;
});

ipcMain.handle('db:backup', async () => {
  persistSync();
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(
    d.getHours()
  ).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow!, {
    title: 'Sao lưu dữ liệu GaraPro',
    defaultPath: path.join(app.getPath('documents'), `GaraPro_SaoLuu_${stamp}.db`),
    filters: [{ name: 'GaraPro Database', extensions: ['db'] }]
  });
  if (canceled || !filePath) return { success: false, canceled: true };
  fs.copyFileSync(getDbPath(), filePath);
  return { success: true, filePath };
});

ipcMain.handle('db:restore', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow!, {
    title: 'Chọn file sao lưu để khôi phục',
    filters: [{ name: 'GaraPro Database', extensions: ['db'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths[0]) return { success: false, canceled: true };
  persistSync();
  const safety = getDbPath().replace(/\.db$/, `_truoc_khoi_phuc_${Date.now()}.db`);
  if (fs.existsSync(getDbPath())) fs.copyFileSync(getDbPath(), safety);
  reloadFromFile(filePaths[0]);
  return { success: true, safety };
});

function autoDailyBackup() {
  setTimeout(async () => {
    try {
      persistSync();
      const dir = path.join(path.dirname(getDbPath()), 'TuDongSaoLuu');
      await fs.promises.mkdir(dir, { recursive: true });
      const d = new Date();
      const name = `garapro_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.db`;
      const target = path.join(dir, name);
      if (!fs.existsSync(target) && fs.existsSync(getDbPath())) {
        await fs.promises.copyFile(getDbPath(), target);
      }
      const files = (await fs.promises.readdir(dir)).filter((f) => f.endsWith('.db')).sort();
      while (files.length > 30) {
        await fs.promises.rm(path.join(dir, files.shift()!));
      }
    } catch (err) {
      console.error('Auto backup failed', err);
    }
  }, 3000);
}

// ------------------------------------------------------------
// Remote GitHub Releases OTA Auto-Updater
// ------------------------------------------------------------

function getDefaultGithubRepo(): string {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg.githubRepo || '';
  } catch {
    return '';
  }
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function httpsGetJson(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'GaraPro-Desktop-Updater', Accept: 'application/vnd.github+json' } },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          httpsGetJson(res.headers.location).then(resolve, reject);
          return;
        }
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`GitHub API HTTP ${res.statusCode}: Không tìm thấy bản phát hành trên kho lưu trữ này`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
  });
}

function downloadFileWithProgress(url: string, destPath: string, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = (targetUrl: string) => {
      https
        .get(targetUrl, { headers: { 'User-Agent': 'GaraPro-Desktop-Updater' } }, (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            request(res.headers.location);
            return;
          }
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`Tải bản cập nhật thất bại (HTTP ${res.statusCode})`));
            return;
          }
          const total = parseInt(res.headers['content-length'] || '0', 10);
          let received = 0;
          const file = fs.createWriteStream(destPath);
          res.on('data', (chunk: Buffer) => {
            received += chunk.length;
            if (total > 0) onProgress(Math.min(100, Math.round((received / total) * 100)));
          });
          res.pipe(file);
          file.on('finish', () => file.close(() => resolve()));
          file.on('error', (err) => {
            fs.rm(destPath, () => undefined);
            reject(err);
          });
        })
        .on('error', reject);
    };
    request(url);
  });
}

ipcMain.handle('updater:getConfig', async () => {
  const saved = services.getSetting('github_repo', '');
  return {
    currentVersion: app.getVersion(),
    repo: saved || getDefaultGithubRepo()
  };
});

ipcMain.handle('updater:check', async (_e, customRepo?: string) => {
  const repo = (customRepo || services.getSetting('github_repo', '') || getDefaultGithubRepo()).trim();
  if (!repo || !repo.includes('/')) {
    return { ok: false, error: 'Chưa cấu hình địa chỉ kho GitHub (ví dụ: ten-tai-khoan/gara-pro-desktop)' };
  }
  services.setSetting('github_repo', repo);
  try {
    const rel = await httpsGetJson(`https://api.github.com/repos/${repo}/releases/latest`);
    const latestTag = String(rel.tag_name || '').replace(/^v/i, '');
    const current = app.getVersion();
    const hasUpdate = compareSemver(latestTag, current) > 0;
    const exeAsset = (rel.assets || []).find((a: any) => String(a.name || '').toLowerCase().endsWith('.exe'));
    return {
      ok: true,
      currentVersion: current,
      latestVersion: latestTag,
      hasUpdate,
      releaseName: rel.name || rel.tag_name,
      releaseNotes: rel.body || '',
      publishedAt: rel.published_at || '',
      htmlUrl: rel.html_url || `https://github.com/${repo}/releases`,
      downloadUrl: exeAsset?.browser_download_url || '',
      assetName: exeAsset?.name || ''
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('updater:install', async (_e, downloadUrl: string, assetName: string) => {
  if (!downloadUrl) return { ok: false, error: 'Bản phát hành chưa đính kèm file bộ cài .exe' };
  const dest = path.join(os.tmpdir(), assetName || `GaraPro-Update-${Date.now()}.exe`);
  try {
    await downloadFileWithProgress(downloadUrl, dest, (pct) => {
      mainWindow?.webContents.send('updater:progress', pct);
    });
    persistSync();
    const child = spawn(dest, [], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 400);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
});

// ------------------------------------------------------------
// Generic API dispatcher -> services
// ------------------------------------------------------------

ipcMain.handle('api', async (_e, method: string, args: any[]) => {
  const fn = (services as any)[method];
  if (typeof fn !== 'function') return { ok: false, error: `API không tồn tại: ${method}` };
  try {
    const data = await fn(...(args || []));
    return { ok: true, data };
  } catch (err: any) {
    console.error(`[api:${method}]`, err);
    return { ok: false, error: err?.message || String(err) };
  }
});

app.whenReady().then(async () => {
  const dataDir = resolveDataDir();
  await openDatabase(path.join(dataDir, 'garapro.db'));
  try {
    seedIfEmpty();
    persistSync();
  } catch (err) {
    console.error('Seed failed', err);
  }
  createWindow();
  // Pre-warm print window in idle time
  setTimeout(() => getOrCreatePrintWindow(), 1500);
  autoDailyBackup();
});

app.on('before-quit', () => {
  try {
    persistSync();
  } catch {
    /* ignore */
  }
});

app.on('window-all-closed', () => {
  try {
    persistSync();
  } catch {
    /* ignore */
  }
  app.quit();
});
