/**
 * Main Process for AI Chatbot Electron Application
 * 
 * This file handles:
 * - Electron app lifecycle and window management
 * - Local LLM (Large Language Model) initialization and management using node-llama-cpp
 * - IPC (Inter-Process Communication) between main and renderer processes
 * - File system operations for the AI's file management capabilities
 * - Model switching between different AI models
 * 
 * Architecture:
 * - Uses node-llama-cpp for local AI model inference (no internet required)
 * - Supports multiple GGUF format models (Phi-3, SmolLM2, etc.)
 * - Implements secure file operations for AI to manage files
 * - Maintains chat session state with conversation memory
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

/**
 * Electron Security Configuration
 * Disable sandboxing for development to prevent common Linux issues
 * These flags help with compatibility on various Linux distributions
 * 
 * IMPORTANT: Set environment variable before app initialization for AppImage compatibility
 */
process.env.ELECTRON_DISABLE_SANDBOX = '1';

app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-setuid-sandbox');
app.commandLine.appendSwitch('disable-dev-shm-usage');

// Global reference to the main application window
let win;

/**
 * Create the main application window
 * Configures security settings and loads the UI
 */
function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: '#0b0d10',  // Dark theme background
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,    // Security: isolate context
      sandbox: false,            // Needed for file operations
      nodeIntegration: false     // Security: disable node in renderer
    }
  });
  win.loadFile('index.html');
}

/**
 * Get the base path for resources (models, etc.)
 * Handles both development and packaged app scenarios
 */
function resourcesBase() {
  return app.isPackaged ? process.resourcesPath : __dirname;
}

/**
 * Default AI model configuration
 * Change this to switch the default model
 * Supported formats: GGUF files (quantized models for efficiency)
 */
const modelFile = 'Phi-3-mini-4k-instruct-q4.gguf';

/**
 * Get the full path to the current AI model file
 */
function modelPathWithinApp() {
  return path.join(resourcesBase(), 'models', modelFile);
}

/**
 * Display error messages to the user
 * Shows errors both in console and UI (alert or system dialog)
 */
function surfaceErrorBox(prefix, err) {
  const msg = `${prefix}\n\n${err?.message || err}`;
  console.error(msg);
  if (win && !win.isDestroyed()) {
    // Show in app if window is available
    win.webContents.executeJavaScript(`alert(${JSON.stringify(msg)})`).catch(() => {});
  } else {
    // Show system dialog if no window
    dialog.showErrorBox('Startup error', msg);
  }
}

/**
 * ===== LLM (Large Language Model) State Management =====
 * 
 * These variables maintain the state of the AI model and chat session.
 * The architecture uses node-llama-cpp which runs models locally without internet.
 * 
 * State hierarchy:
 * llama -> model -> context -> sequence -> session
 * Each level manages different aspects of the AI inference pipeline.
 */

let llama = null;              // Main llama instance (manages the AI runtime)
let model = null;              // Loaded AI model (e.g., Phi-3, SmolLM2)
let context = null;            // Model context (memory and processing state)
let sequence = null;           // Conversation sequence (maintains chat flow)
let session = null;            // Chat session (handles conversation memory and system prompts)
let LlamaChatSession = null;   // Class reference for creating new sessions

/**
 * Initialize the Local LLM System
 * 
 * This function:
 * 1. Loads the node-llama-cpp library (ESM import)
 * 2. Finds and loads the specified AI model file
 * 3. Creates context with optimal settings for the model
 * 4. Sets up a reusable chat session with memory
 * 
 * @param {Object} options - Configuration options
 * @param {string} options.systemPrompt - Initial system prompt for the AI
 */
async function initLLM({ systemPrompt = '' } = {}) {
  // Import node-llama-cpp (ESM-only module)
  const mod = await import('node-llama-cpp');
  const { getLlama } = mod;
  LlamaChatSession = mod.LlamaChatSession;

  // Verify required APIs are available
  if (!getLlama || !LlamaChatSession) {
    throw new Error('node-llama-cpp APIs missing (getLlama / LlamaChatSession). Check install/build.');
  }

  // Verify model file exists
  const mp = modelPathWithinApp();
  if (!fs.existsSync(mp)) {
    throw new Error(`Model file not found:\n${mp}\nPlace a .gguf under ./models/`);
  }

  // Initialize the llama runtime with automatic binary selection
  llama = await getLlama({ build: 'auto' });

  // Load the AI model from file
  model = await llama.loadModel({ modelPath: mp });
  
  /**
   * Create model context with optimized settings
   * 
   * Context Size Guidelines:
   * - Phi-3 Mini 4K: Use 4096 (matches training context)
   * - Llama-3.1-8B or Qwen2.5-7B: Can use 8192 or 16384
   * - Larger context = more memory usage but longer conversations
   */
  context = await model.createContext({
    seed: 0,                                    // Deterministic generation
    contextSize: 4096,                          // Context window size
    threads: Math.max(2, os.cpus().length - 1) // Use most CPU cores, leave 1 for system
  });

  /**
   * Create a reusable sequence for the conversation
   * 
   * IMPORTANT: We allocate once and reuse to:
   * - Maintain conversation memory across messages
   * - Avoid exhausting the context sequence pool
   * - Ensure consistent chat experience
   */
  sequence = context.getSequence();
  
  // Create the chat session that manages conversation state
  session = new LlamaChatSession({
    contextSequence: sequence,
    systemPrompt: systemPrompt || ''
  });
}

/**
 * ===== IPC (Inter-Process Communication) Setup =====
 * 
 * This section handles communication between the main process (this file) 
 * and the renderer process (renderer.js). It exposes secure APIs for:
 * - AI text generation and chat management
 * - File system operations for the AI's tool capabilities
 * - Model switching between different AI models
 * 
 * Security Note: All file operations go through the main process for security.
 * The renderer process cannot directly access the file system.
 */
function wireIPC() {
  /**
   * LLM Text Generation Handler
   * 
   * Processes user messages and generates AI responses using the loaded model.
   * Maintains conversation history within the same session for context continuity.
   * 
   * @param {Object} params - Generation parameters
   * @param {string} params.system - System prompt (instructions for the AI)
   * @param {string} params.prompt - User's message/prompt
   * @param {number} params.temperature - Generation randomness (0.0-2.0)
   * @param {number} params.maxTokens - Maximum response length
   */
  ipcMain.handle('llm:generate', async (_evt, { system, prompt, temperature = 0.7, maxTokens = 768 }) => {
    if (!session) return { error: 'Model not ready. See console for init errors.' };
    try {
      // Update system prompt if provided
      if (typeof system === 'string' && typeof session.setSystemPrompt === 'function') {
        session.setSystemPrompt(system);
      }
      // Generate AI response using the current session
      const text = await session.prompt(prompt, { temperature, maxTokens });
      return { text };
    } catch (e) {
      return { error: e.message || String(e) };
    }
  });

  /**
   * Chat Session Reset Handler
   * 
   * Clears conversation history and starts fresh. Used when the user
   * clicks "Clear chat" or wants to start a new conversation context.
   */
  ipcMain.handle('llm:reset', async (_evt, { systemPrompt = '' } = {}) => {
    try {
      if (!context) return { error: 'Context not ready.' };
      // Clean up old sequence if possible
      try { await sequence?.dispose?.(); } catch { /* ignore disposal errors */ }
      // Create fresh sequence and session
      sequence = context.getSequence();
      session = new LlamaChatSession({ contextSequence: sequence, systemPrompt });
      return { ok: true };
    } catch (e) {
      return { error: e.message || String(e) };
    }
  });

  /**
   * ===== File System Operation Handlers =====
   * 
   * These handlers enable the AI to work with files and directories.
   * All operations are performed securely in the main process to prevent
   * direct file system access from the renderer process.
   */

  // Directory selection dialog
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

  // Read directory contents (files and subdirectories)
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

  // Read file content as UTF-8 text
  ipcMain.handle('fs:read-file', async (_evt, filePath) => {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      return { content };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Write content to file (creates directories if needed)
  ipcMain.handle('fs:write-file', async (_evt, filePath, content) => {
    try {
      // Ensure parent directory exists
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

  // Delete a file
  ipcMain.handle('fs:delete-file', async (_evt, filePath) => {
    try {
      fs.unlinkSync(filePath);
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Create a directory (recursive)
  ipcMain.handle('fs:create-directory', async (_evt, dirPath) => {
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Delete a directory and all its contents
  ipcMain.handle('fs:delete-directory', async (_evt, dirPath) => {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Move/rename a file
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

  /**
   * Model Switching Handler
   * 
   * Allows switching between different AI models at runtime.
   * Properly disposes of old model resources and loads the new model.
   */
  ipcMain.handle('llm:switch-model', async (_evt, modelPath) => {
    try {
      const fullModelPath = path.join(resourcesBase(), modelPath);
      
      // Verify new model file exists
      if (!fs.existsSync(fullModelPath)) {
        return { error: `Model file not found: ${modelPath}` };
      }

      // Clean up current model resources
      try {
        await sequence?.dispose?.();
        await context?.dispose?.();
        await model?.dispose?.();
      } catch (e) {
        console.warn('Error disposing resources:', e);
      }

      // Load the new model
      console.log('Switching to model:', fullModelPath);
      model = await llama.loadModel({ modelPath: fullModelPath });
      context = await model.createContext({
        seed: 0,
        contextSize: 4096,
        threads: Math.max(2, os.cpus().length - 1)
      });

      // Create new session with fresh state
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

/**
 * ===== Application Lifecycle =====
 * 
 * Handle Electron app startup, shutdown, and platform-specific behaviors
 */

// Initialize the application when Electron is ready
app.whenReady().then(async () => {
  createWindow();     // Create the main UI window
  wireIPC();         // Set up communication handlers
  
  // Initialize the AI model system
  try {
    console.log('Loading model from:', modelPathWithinApp());
    await initLLM();
    console.log('LLM ready.');
  } catch (e) {
    surfaceErrorBox('LLM init failed.', e);
  }
});

// Handle app shutdown (Windows/Linux behavior)
app.on('window-all-closed', () => { 
  if (process.platform !== 'darwin') app.quit(); 
});

// Handle app reactivation (macOS behavior)
app.on('activate', () => { 
  if (BrowserWindow.getAllWindows().length === 0) createWindow(); 
});
