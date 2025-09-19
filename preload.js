/**
 * Preload Script for AI Chatbot Electron Application
 * 
 * This script runs in the renderer process but has access to Node.js APIs.
 * It uses contextBridge to securely expose APIs to the renderer process
 * while maintaining security isolation between main and renderer processes.
 * 
 * Security Model:
 * - Main process (main.js) handles all Node.js operations and LLM interactions
 * - Renderer process (renderer.js) handles UI and user interactions  
 * - Preload script bridges them safely using contextBridge
 */

const { contextBridge, ipcRenderer } = require('electron');

/**
 * LLM (Large Language Model) API Bridge
 * Exposes LLM operations to the renderer process for AI chat functionality
 */
contextBridge.exposeInMainWorld('llm', {
  // Generate AI response using the loaded model
  generate: (opts) => ipcRenderer.invoke('llm:generate', opts),
  
  // Reset the chat session (clears conversation history)
  reset: (opts) => ipcRenderer.invoke('llm:reset', opts),
  
  // Switch between different AI models
  switchModel: (modelPath) => ipcRenderer.invoke('llm:switch-model', modelPath),
  
  // Future streaming support (not yet implemented)
  startStream: (opts) => ipcRenderer.invoke('llm:startStream', opts),
  stop: () => ipcRenderer.send('llm:stop')
});

/**
 * Application API Bridge
 * Exposes general application operations
 */
contextBridge.exposeInMainWorld('app', {
  // Open application logs (for debugging)
  openLogs: () => ipcRenderer.send('app:open-logs')
});

/**
 * File System API Bridge
 * Exposes secure file operations to enable the AI to work with files
 * All file operations go through the main process for security
 */
contextBridge.exposeInMainWorld('fileSystem', {
  // Directory operations
  selectDirectory: () => ipcRenderer.invoke('fs:select-directory'),
  readDirectory: (path) => ipcRenderer.invoke('fs:read-directory', path),
  createDirectory: (path) => ipcRenderer.invoke('fs:create-directory', path),
  deleteDirectory: (path) => ipcRenderer.invoke('fs:delete-directory', path),
  
  // File operations
  readFile: (path) => ipcRenderer.invoke('fs:read-file', path),
  writeFile: (path, content) => ipcRenderer.invoke('fs:write-file', path, content),
  deleteFile: (path) => ipcRenderer.invoke('fs:delete-file', path),
  moveFile: (oldPath, newPath) => ipcRenderer.invoke('fs:move-file', oldPath, newPath)
});
