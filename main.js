// main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

// You're on a nosuid mount: disable Chromium's setuid sandbox for dev
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-setuid-sandbox');
app.commandLine.appendSwitch('disable-dev-shm-usage');

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: '#0b0d10',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
      nodeIntegration: false
    }
  });
  win.loadFile('index.html');
}

function resourcesBase() {
  return app.isPackaged ? process.resourcesPath : __dirname;
}

// >>> Set this to your actual model file in ./models/
const modelFile = 'Phi-3-mini-4k-instruct-q4.gguf';

function modelPathWithinApp() {
  return path.join(resourcesBase(), 'models', modelFile);
}

function surfaceErrorBox(prefix, err) {
  const msg = `${prefix}\n\n${err?.message || err}`;
  console.error(msg);
  if (win && !win.isDestroyed()) {
    win.webContents.executeJavaScript(`alert(${JSON.stringify(msg)})`).catch(() => {});
  } else {
    dialog.showErrorBox('Startup error', msg);
  }
}

// ===== LLM state =====
let llama = null;
let model = null;
let context = null;
let sequence = null;          // reuse one sequence for whole chat
let session = null;           // reuse one session (keeps memory)
let LlamaChatSession = null;

async function initLLM({ systemPrompt = '' } = {}) {
  const mod = await import('node-llama-cpp');    // ESM-only
  const { getLlama } = mod;
  LlamaChatSession = mod.LlamaChatSession;

  if (!getLlama || !LlamaChatSession) {
    throw new Error('node-llama-cpp APIs missing (getLlama / LlamaChatSession). Check install/build.');
  }

  const mp = modelPathWithinApp();
  if (!fs.existsSync(mp)) {
    throw new Error(`Model file not found:\n${mp}\nPlace a .gguf under ./models/`);
  }

  // Build/download a binary matching this Electron ABI if needed
  llama = await getLlama({ build: 'auto' });

  // ---- IMPORTANT: For Phi-3 Mini 4K, keep contextSize at 4096 to avoid overflow warning.
  // If you switch to a long-context model (e.g., Llama-3.1-8B or Qwen2.5-7B),
  // you can raise this to 8192 or 16384.
  model = await llama.loadModel({ modelPath: mp });
  context = await model.createContext({
    seed: 0,
    contextSize: 4096,                      // match training context for Phi-3 Mini 4K
    threads: Math.max(2, os.cpus().length - 1)
  });

  // ✅ CORRECT API: getSequence() (not createSequence)
  // Allocate ONCE and reuse so the chat retains memory and we don't exhaust the pool.
  sequence = context.getSequence();
  session = new LlamaChatSession({
    contextSequence: sequence,
    systemPrompt: systemPrompt || ''
  });
}

// IPC
function wireIPC() {
  // Generate: reuses the same session (preserves chat history)
  ipcMain.handle('llm:generate', async (_evt, { system, prompt, temperature = 0.7, maxTokens = 768 }) => {
    if (!session) return { error: 'Model not ready. See console for init errors.' };
    try {
      if (typeof system === 'string' && typeof session.setSystemPrompt === 'function') {
        session.setSystemPrompt(system);
      }
      const text = await session.prompt(prompt, { temperature, maxTokens });
      return { text };
    } catch (e) {
      return { error: e.message || String(e) };
    }
  });

  // Reset: start a fresh sequence/session (use on "Clear chat")
  ipcMain.handle('llm:reset', async (_evt, { systemPrompt = '' } = {}) => {
    try {
      if (!context) return { error: 'Context not ready.' };
      // If your version provides dispose(), free the old one (optional)
      try { await sequence?.dispose?.(); } catch { /* ignore */ }
      sequence = context.getSequence();  // allocate a new one
      session = new LlamaChatSession({ contextSequence: sequence, systemPrompt });
      return { ok: true };
    } catch (e) {
      return { error: e.message || String(e) };
    }
  });

  // File system operations
  ipcMain.handle('fs:select-directory', async () => {
    try {
      const result = await dialog.showOpenDialog(win, {
        properties: ['openDirectory']
      });
      if (result.canceled) return { canceled: true };
      return { path: result.filePaths[0] };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:read-directory', async (_evt, dirPath) => {
    try {
      const items = [];
      const files = fs.readdirSync(dirPath, { withFileTypes: true });
      
      for (const file of files) {
        const fullPath = path.join(dirPath, file.name);
        const stats = fs.statSync(fullPath);
        
        items.push({
          name: file.name,
          path: fullPath,
          isDirectory: file.isDirectory(),
          size: stats.size,
          modified: stats.mtime
        });
      }
      
      return { items };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:read-file', async (_evt, filePath) => {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      return { content };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:write-file', async (_evt, filePath, content) => {
    try {
      // Ensure directory exists
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, content, 'utf8');
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:delete-file', async (_evt, filePath) => {
    try {
      fs.unlinkSync(filePath);
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:create-directory', async (_evt, dirPath) => {
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:delete-directory', async (_evt, dirPath) => {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('fs:move-file', async (_evt, oldPath, newPath) => {
    try {
      // Ensure destination directory exists
      const dir = path.dirname(newPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.renameSync(oldPath, newPath);
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Model switching
  ipcMain.handle('llm:switch-model', async (_evt, modelPath) => {
    try {
      const fullModelPath = path.join(resourcesBase(), modelPath);
      
      if (!fs.existsSync(fullModelPath)) {
        return { error: `Model file not found: ${modelPath}` };
      }

      // Dispose of current resources
      try {
        await sequence?.dispose?.();
        await context?.dispose?.();
        await model?.dispose?.();
      } catch (e) {
        console.warn('Error disposing resources:', e);
      }

      // Load new model
      console.log('Switching to model:', fullModelPath);
      model = await llama.loadModel({ modelPath: fullModelPath });
      context = await model.createContext({
        seed: 0,
        contextSize: 4096,
        threads: Math.max(2, os.cpus().length - 1)
      });

      sequence = context.getSequence();
      session = new LlamaChatSession({
        contextSequence: sequence,
        systemPrompt: ''
      });

      console.log('Model switched successfully');
      return { success: true };
    } catch (e) {
      console.error('Model switch failed:', e);
      return { error: e.message };
    }
  });
}

app.whenReady().then(async () => {
  createWindow();
  wireIPC();

  try {
    console.log('Loading model from:', modelPathWithinApp());
    await initLLM();
    console.log('LLM ready.');
  } catch (e) {
    surfaceErrorBox('LLM init failed.', e);
  }
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
