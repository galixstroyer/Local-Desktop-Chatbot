/**
 * Renderer Process for AI Chatbot Electron Application
 * 
 * This file handles the user interface and user interactions for the AI chatbot.
 * It runs in the renderer process and communicates with the main process via IPC
 * through the APIs exposed in preload.js.
 * 
 * Key Features:
 * - Chat interface with multiple conversation management
 * - File system workspace integration
 * - AI tool execution and visualization
 * - Model switching and configuration
 * - Local storage for persistence
 * 
 * Architecture:
 * - Uses vanilla JavaScript for maximum compatibility
 * - Implements secure communication via contextBridge APIs
 * - Maintains local state with localStorage persistence
 * - Provides real-time UI updates and feedback
 */

/**
 * Utility function for quick DOM element selection
 * @param {string} id - Element ID to select
 * @returns {Element} The DOM element
 */
const $ = (id) => document.getElementById(id);

/**
 * ===== DOM Element References =====
 * 
 * Cache references to frequently used DOM elements for performance
 * and cleaner code. These elements are defined in index.html.
 */

// Main chat interface elements
const messagesEl = $('messages');        // Chat message container
const inputEl = $('input');              // User input textarea
const sendBtn = $('send');               // Send message button
const stopBtn = $('stop');               // Stop generation button (future feature)
const statusEl = $('status');            // Status indicator

// AI configuration elements
const sysEl = $('sys');                  // System prompt textarea
const tempEl = $('temp');                // Temperature slider
const tempValEl = $('tempVal');          // Temperature display
const maxTokEl = $('maxtok');            // Max tokens input
const clearBtn = $('clear');             // Clear chat button
const openLogs = $('openLogs');          // Open logs link

// Model management elements
const modelSelectEl = $('modelSelect');   // Model selection dropdown
const switchModelBtn = $('switchModel'); // Switch model button

// Chat management elements
const newChatBtn = $('newChat');         // New chat button
const chatListEl = $('chatList');        // Chat list container

// Workspace/file management elements
const selectDirBtn = $('selectDir');     // Directory selection button
const workspaceInfoEl = $('workspaceInfo'); // Workspace info display
const fileTreeEl = $('fileTree');       // File tree container

/**
 * ===== Application State =====
 * 
 * Global state variables that maintain the application's current state.
 * These are synchronized with localStorage for persistence across sessions.
 */

// Chat Management State
let currentChatId = null;  // ID of the currently active chat
let chats = {};           // Object containing all chat data

// Workspace State
let currentWorkspace = null;  // Path to the currently selected workspace directory
let selectedFile = null;     // Path to the currently selected file in the file tree

// --- UI state + persistence
(function initUI() {
  // Load system prompt from localStorage or keep the default from HTML
  const savedSys = localStorage.getItem('sys');
  if (savedSys) {
    sysEl.value = savedSys;
  }
  // If no saved prompt, the textarea already has the default content from HTML
  
  tempEl.value = localStorage.getItem('temp') || '0.7';
  tempValEl.textContent = tempEl.value;
  maxTokEl.value = localStorage.getItem('maxtok') || '768';

  // Load chats from localStorage
  loadChats();
  
  // If no chats exist, create a default one
  if (Object.keys(chats).length === 0) {
    createNewChat('General Chat');
  } else {
    // Load the last active chat or the first one
    const lastChatId = localStorage.getItem('lastChatId');
    const chatId = lastChatId && chats[lastChatId] ? lastChatId : Object.keys(chats)[0];
    switchToChat(chatId);
  }

  tempEl.addEventListener('input', () => (tempValEl.textContent = tempEl.value));
  for (const [k, el] of Object.entries({ sys: sysEl, temp: tempEl, maxtok: maxTokEl })) {
    el.addEventListener('change', () => localStorage.setItem(k, el.value));
  }
})();

function loadChats() {
  chats = JSON.parse(localStorage.getItem('chats') || '{}');
  renderChatList();
}

function saveChats() {
  localStorage.setItem('chats', JSON.stringify(chats));
  localStorage.setItem('lastChatId', currentChatId);
}

function generateChatId() {
  return 'chat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function createNewChat(title = null) {
  const chatId = generateChatId();
  const chatTitle = title || `Chat ${Object.keys(chats).length + 1}`;
  
  chats[chatId] = {
    id: chatId,
    title: chatTitle,
    messages: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  
  saveChats();
  renderChatList();
  switchToChat(chatId);
  
  return chatId;
}

function deleteChat(chatId) {
  if (Object.keys(chats).length <= 1) {
    alert('Cannot delete the last chat. Create a new one first.');
    return;
  }
  
  if (confirm('Are you sure you want to delete this chat?')) {
    delete chats[chatId];
    
    if (currentChatId === chatId) {
      // Switch to another chat
      const remainingChatIds = Object.keys(chats);
      if (remainingChatIds.length > 0) {
        switchToChat(remainingChatIds[0]);
      }
    }
    
    saveChats();
    renderChatList();
  }
}

function switchToChat(chatId) {
  if (!chats[chatId]) return;
  
  // Save current chat messages if switching from another chat
  if (currentChatId && chats[currentChatId]) {
    saveCurrentChatMessages();
  }
  
  currentChatId = chatId;
  
  // Clear messages and load chat history
  messagesEl.innerHTML = '';
  const chat = chats[chatId];
  
  for (const msg of chat.messages) {
    addMessage(msg.role, msg.content, false);
  }
  
  // Update UI
  renderChatList();
  localStorage.setItem('lastChatId', chatId);
}

function saveCurrentChatMessages() {
  if (!currentChatId || !chats[currentChatId]) return;
  
  const items = [...messagesEl.querySelectorAll('.msg')].map(node => ({
    role: node.classList.contains('user') ? 'user' : 'assistant',
    content: node.dataset.raw || node.innerText.replace(/^(You|Assistant)\n/, ''),
    timestamp: new Date().toISOString()
  }));
  
  chats[currentChatId].messages = items;
  chats[currentChatId].updatedAt = new Date().toISOString();
  
  // Update title based on first message if it's still default
  if (items.length > 0 && chats[currentChatId].title.startsWith('Chat ')) {
    const firstUserMessage = items.find(m => m.role === 'user');
    if (firstUserMessage) {
      chats[currentChatId].title = firstUserMessage.content.slice(0, 30) + (firstUserMessage.content.length > 30 ? '...' : '');
    }
  }
  
  saveChats();
}

function renderChatList() {
  const chatIds = Object.keys(chats).sort((a, b) => 
    new Date(chats[b].updatedAt) - new Date(chats[a].updatedAt)
  );
  
  if (chatIds.length === 0) {
    chatListEl.innerHTML = '<div class="empty-state">No chats yet.<br>Click + to create one.</div>';
    return;
  }
  
  chatListEl.innerHTML = chatIds.map(chatId => {
    const chat = chats[chatId];
    const isActive = chatId === currentChatId;
    const messageCount = chat.messages.length;
    
    return `
      <div class="chat-item ${isActive ? 'active' : ''}" data-chat-id="${chatId}">
        <div class="chat-info">
          <div class="chat-title">${escapeHtml(chat.title)}</div>
          <div class="chat-meta">${messageCount} messages</div>
        </div>
        <button class="chat-delete" data-chat-id="${chatId}" title="Delete chat">×</button>
      </div>
    `;
  }).join('');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function saveHistory() {
  saveCurrentChatMessages();
}

function addMessage(role, content, persist = true) {
  const wrapper = document.createElement('div');
  wrapper.className = `msg ${role === 'user' ? 'user' : 'bot'}`;

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = role === 'user' ? 'You' : 'Assistant';

  const body = document.createElement('div');
  body.textContent = content;
  wrapper.dataset.raw = content;

  wrapper.prepend(meta);
  wrapper.appendChild(body);
  messagesEl.appendChild(wrapper);
  messagesEl.scrollTop = messagesEl.scrollHeight;

  if (persist) {
    saveHistory();
    renderChatList(); // Update chat list to show new message count
  }
}

function setBusy(b) {
  sendBtn.disabled = b;
  stopBtn.disabled = !b;
  statusEl.textContent = b ? 'Thinking…' : 'Idle';
}

/**
 * Helper function to resolve file paths relative to the current workspace
 * @param {string} filePath - The file path from the AI tool call
 * @returns {string} The resolved absolute path
 */
function resolveWorkspacePath(filePath) {
  // If no workspace is selected, return the path as-is
  if (!currentWorkspace) {
    return filePath;
  }
  
  // If the path is already absolute (starts with / on Unix or C:\ on Windows), use it as-is
  if (filePath.startsWith('/') || /^[A-Za-z]:/.test(filePath)) {
    return filePath;
  }
  
  // For relative paths, join with the current workspace
  return currentWorkspace + '/' + filePath;
}

/**
 * Tool execution functions
 * Handles file operations requested by the AI, ensuring they work within the selected workspace
 */
async function executeFileOperation(operation, params) {
  try {
    let result;
    switch (operation.toUpperCase()) {
      case 'READ_FILE':
        if (!params.path) return { error: 'Missing file path' };
        const readPath = resolveWorkspacePath(params.path);
        result = await window.fileSystem.readFile(readPath);
        return result.error ? { error: result.error } : { success: true, content: result.content };
      
      case 'WRITE_FILE':
        if (!params.path) return { error: 'Missing file path' };
        if (params.content === undefined) return { error: 'Missing file content' };
        
        // Handle escaped characters in content
        let content = params.content;
        if (typeof content === 'string') {
          content = content.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\'/g, "'");
        }
        
        const writePath = resolveWorkspacePath(params.path);
        result = await window.fileSystem.writeFile(writePath, content);
        if (result.success) {
          await loadFileTree(); // Refresh file tree
          return { success: true, message: `File written: ${params.path} (${writePath})` };
        }
        return { error: result.error };
      
      case 'DELETE_FILE':
        if (!params.path) return { error: 'Missing file path' };
        const deletePath = resolveWorkspacePath(params.path);
        result = await window.fileSystem.deleteFile(deletePath);
        if (result.success) {
          await loadFileTree(); // Refresh file tree
          return { success: true, message: `File deleted: ${params.path} (${deletePath})` };
        }
        return { error: result.error };
      
      case 'CREATE_DIR':
        if (!params.path) return { error: 'Missing directory path' };
        const createDirPath = resolveWorkspacePath(params.path);
        result = await window.fileSystem.createDirectory(createDirPath);
        if (result.success) {
          await loadFileTree(); // Refresh file tree
          return { success: true, message: `Directory created: ${params.path} (${createDirPath})` };
        }
        return { error: result.error };
      
      case 'DELETE_DIR':
        if (!params.path) return { error: 'Missing directory path' };
        const deleteDirPath = resolveWorkspacePath(params.path);
        result = await window.fileSystem.deleteDirectory(deleteDirPath);
        if (result.success) {
          await loadFileTree(); // Refresh file tree
          return { success: true, message: `Directory deleted: ${params.path} (${deleteDirPath})` };
        }
        return { error: result.error };
      
      case 'MOVE_FILE':
        if (!params.oldPath) return { error: 'Missing source path' };
        if (!params.newPath) return { error: 'Missing destination path' };
        const resolvedOldPath = resolveWorkspacePath(params.oldPath);
        const resolvedNewPath = resolveWorkspacePath(params.newPath);
        result = await window.fileSystem.moveFile(resolvedOldPath, resolvedNewPath);
        if (result.success) {
          await loadFileTree(); // Refresh file tree
          return { success: true, message: `File moved: ${params.oldPath} → ${params.newPath}` };
        }
        return { error: result.error };
      
      default:
        return { error: `Unknown operation: ${operation}` };
    }
  } catch (e) {
    return { error: e.message };
  }
}

function parseAndExecuteTools(responseText) {
  const toolRegex = /(READ_FILE|WRITE_FILE|DELETE_FILE|CREATE_DIR|DELETE_DIR|MOVE_FILE)\s*\(\s*([^)]+?)\s*\)/gi;
  const matches = [...responseText.matchAll(toolRegex)];
  
  return Promise.all(matches.map(async match => {
    const [fullMatch, operation, paramString] = match;
    
    try {
      // Parse parameters more robustly
      const params = {};
      
      if (operation === 'WRITE_FILE') {
        // Parse WRITE_FILE("path", "content") format
        // Use a more sophisticated approach to handle nested quotes
        const cleanParams = paramString.trim();
        
        // Try to parse as if it's proper comma-separated quoted strings
        const quotedStringRegex = /"([^"\\]*(\\.[^"\\]*)*)"/g;
        const quotedMatches = [...cleanParams.matchAll(quotedStringRegex)];
        
        if (quotedMatches.length >= 2) {
          params.path = quotedMatches[0][1];
          params.content = quotedMatches[1][1];
        } else {
          // Fallback: split on comma and hope for the best
          const commaIndex = cleanParams.indexOf(',');
          if (commaIndex !== -1) {
            params.path = cleanParams.substring(0, commaIndex).trim().replace(/^["']|["']$/g, '');
            params.content = cleanParams.substring(commaIndex + 1).trim().replace(/^["']|["']$/g, '');
          } else {
            params.path = cleanParams.replace(/^["']|["']$/g, '');
            params.content = '';
          }
        }
      } else if (operation === 'MOVE_FILE') {
        // Parse MOVE_FILE("oldpath", "newpath") format
        const quotedStringRegex = /"([^"\\]*(\\.[^"\\]*)*)"/g;
        const quotedMatches = [...paramString.matchAll(quotedStringRegex)];
        
        if (quotedMatches.length >= 2) {
          params.oldPath = quotedMatches[0][1];
          params.newPath = quotedMatches[1][1];
        } else {
          // Fallback: split on comma
          const parts = paramString.split(',').map(p => p.trim().replace(/^["']|["']$/g, ''));
          params.oldPath = parts[0] || '';
          params.newPath = parts[1] || '';
        }
      } else {
        // Single parameter operations: READ_FILE, DELETE_FILE, CREATE_DIR, DELETE_DIR
        params.path = paramString.trim().replace(/^["']|["']$/g, '');
      }
      
      console.log(`Executing ${operation} with params:`, params);
      
      const result = await executeFileOperation(operation, params);
      
      // Add tool indicator to UI
      addToolIndicator(operation, params, result);
      
      return { operation, params, result };
    } catch (e) {
      console.error('Tool execution error:', e);
      const errorResult = { error: e.message };
      addToolIndicator(operation, {}, errorResult);
      return { operation, params: {}, result: errorResult };
    }
  }));
}

function addToolIndicator(operation, params, result) {
  const indicator = document.createElement('div');
  indicator.className = 'tool-indicator';
  
  const operationName = document.createElement('div');
  operationName.className = 'tool-name';
  operationName.textContent = `🔧 ${operation}`;
  
  const operationParams = document.createElement('div');
  operationParams.className = 'tool-params';
  operationParams.textContent = JSON.stringify(params, null, 2);
  
  const operationResult = document.createElement('div');
  operationResult.className = 'tool-result';
  operationResult.style.marginTop = '4px';
  operationResult.style.fontSize = '11px';
  
  if (result.success) {
    operationResult.style.color = '#7aa2f7';
    operationResult.textContent = `✅ ${result.message || 'Success'}`;
  } else {
    operationResult.style.color = '#ff6b6b';
    operationResult.textContent = `❌ ${result.error}`;
  }
  
  indicator.appendChild(operationName);
  indicator.appendChild(operationParams);
  indicator.appendChild(operationResult);
  
  messagesEl.appendChild(indicator);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// --- main action
async function sendMessage() {
  const text = inputEl.value.trim();
  if (!text) return;

  addMessage('user', text);
  inputEl.value = '';
  setBusy(true);

  // Debug: log what system prompt is being sent
  console.log('System prompt being sent:', sysEl.value);
  console.log('System prompt length:', sysEl.value.length);

  try {
    // Send raw user prompt without manipulation
    const res = await window.llm.generate({
      system: sysEl.value || "",  // Use the actual system prompt from the UI
      prompt: text,  // Send raw user input without modification
      temperature: Number(tempEl.value),
      maxTokens: Number(maxTokEl.value)
    });

    if (res && res.text) {
      // Check for tool calls in the response
      const toolResults = await parseAndExecuteTools(res.text);
      
      // Add the AI response
      addMessage('assistant', res.text);
      
      // If tools were executed, add a summary
      if (toolResults.length > 0) {
        const successCount = toolResults.filter(r => r.result.success).length;
        const totalCount = toolResults.length;
        
        if (successCount === totalCount) {
          addMessage('assistant', `✅ Successfully executed ${totalCount} file operation${totalCount > 1 ? 's' : ''}.`);
        } else {
          addMessage('assistant', `⚠️ Executed ${successCount}/${totalCount} file operations successfully.`);
        }
      }
    } else if (res && res.error) {
      addMessage('assistant', `⚠️ ${res.error}`);
      console.error('LLM error:', res.error);
    } else {
      addMessage('assistant', '⚠️ No response');
      console.warn('No response object from llm.generate', res);
    }
  } catch (e) {
    addMessage('assistant', `⚠️ ${e.message}`);
    console.error(e);
  } finally {
    setBusy(false);
  }
}

// events
sendBtn.addEventListener('click', sendMessage);
inputEl.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    sendMessage();
  }
});
stopBtn.addEventListener('click', () => {
  // wired for future streaming; currently a no-op
  if (window.llm?.stop) window.llm.stop();
});
clearBtn.addEventListener('click', async () => {
  if (!currentChatId) return;
  
  if (confirm('Are you sure you want to clear this chat?')) {
    messagesEl.innerHTML = '';
    chats[currentChatId].messages = [];
    chats[currentChatId].updatedAt = new Date().toISOString();
    saveChats();
    renderChatList();
    
    try {
      await window.llm.reset({ systemPrompt: sysEl.value || '' });
    } catch (e) {
      console.warn('Reset failed:', e);
    }
  }
});
openLogs?.addEventListener('click', (e) => {
  e.preventDefault();
  window.app?.openLogs?.();
});

// Chat management events
newChatBtn.addEventListener('click', () => {
  createNewChat();
});

chatListEl.addEventListener('click', (e) => {
  const chatItem = e.target.closest('.chat-item');
  const deleteBtn = e.target.closest('.chat-delete');
  
  if (deleteBtn) {
    e.stopPropagation();
    const chatId = deleteBtn.dataset.chatId;
    deleteChat(chatId);
  } else if (chatItem) {
    const chatId = chatItem.dataset.chatId;
    switchToChat(chatId);
  }
});

// Model switching
switchModelBtn.addEventListener('click', async () => {
  const selectedModel = modelSelectEl.value;
  switchModelBtn.disabled = true;
  switchModelBtn.textContent = 'Switching...';
  statusEl.textContent = 'Switching model...';
  
  try {
    const result = await window.llm.switchModel(selectedModel);
    if (result.success) {
      addMessage('assistant', `✅ Successfully switched to ${selectedModel.split('/').pop()}`);
      statusEl.textContent = 'Model switched';
      localStorage.setItem('selectedModel', selectedModel);
    } else {
      addMessage('assistant', `⚠️ Failed to switch model: ${result.error}`);
      statusEl.textContent = 'Model switch failed';
    }
  } catch (e) {
    addMessage('assistant', `⚠️ Error switching model: ${e.message}`);
    statusEl.textContent = 'Model switch error';
  } finally {
    switchModelBtn.disabled = false;
    switchModelBtn.textContent = 'Switch Model';
    setTimeout(() => statusEl.textContent = 'Idle', 2000);
  }
});

// Load saved model selection
(function initModelSelection() {
  const savedModel = localStorage.getItem('selectedModel');
  if (savedModel) {
    modelSelectEl.value = savedModel;
  }
})();

// Auto-save current chat when window closes
window.addEventListener('beforeunload', () => {
  saveCurrentChatMessages();
});

// Workspace management functions
async function selectWorkspaceDirectory() {
  try {
    const result = await window.fileSystem.selectDirectory();
    if (result.canceled) return;
    
    currentWorkspace = result.path;
    localStorage.setItem('currentWorkspace', currentWorkspace);
    
    updateWorkspaceInfo();
    await loadFileTree();
  } catch (e) {
    console.error('Failed to select directory:', e);
    addMessage('assistant', `⚠️ Failed to select directory: ${e.message}`);
  }
}

function updateWorkspaceInfo() {
  const pathEl = workspaceInfoEl.querySelector('.workspace-path');
  if (currentWorkspace) {
    pathEl.textContent = currentWorkspace;
    pathEl.title = currentWorkspace;
  } else {
    pathEl.textContent = 'No directory selected';
    pathEl.removeAttribute('title');
  }
}

async function loadFileTree() {
  if (!currentWorkspace) {
    fileTreeEl.innerHTML = '<div class="empty-state">Select a directory to view files</div>';
    return;
  }

  try {
    const result = await window.fileSystem.readDirectory(currentWorkspace);
    if (result.error) {
      fileTreeEl.innerHTML = `<div class="empty-state">Error: ${result.error}</div>`;
      return;
    }

    renderFileTree(result.items, fileTreeEl, currentWorkspace);
  } catch (e) {
    console.error('Failed to load file tree:', e);
    fileTreeEl.innerHTML = '<div class="empty-state">Failed to load files</div>';
  }
}

function renderFileTree(items, container, basePath = '') {
  const sortedItems = items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1; // Directories first
    }
    return a.name.localeCompare(b.name);
  });

  container.innerHTML = sortedItems.map(item => {
    const icon = item.isDirectory ? '📁' : getFileIcon(item.name);
    const isSelected = selectedFile === item.path;
    
    return `
      <div class="file-item ${isSelected ? 'selected' : ''}" data-path="${item.path}" data-is-directory="${item.isDirectory}">
        <span class="file-icon">${icon}</span>
        <span class="file-name" title="${item.name}">${item.name}</span>
      </div>
    `;
  }).join('');
}

function getFileIcon(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  const iconMap = {
    'js': '📄', 'ts': '📄', 'json': '⚙️', 'html': '🌐', 'css': '🎨',
    'py': '🐍', 'java': '☕', 'cpp': '⚡', 'c': '⚡', 'h': '⚡',
    'md': '📝', 'txt': '📄', 'log': '📋', 'xml': '📊', 'yml': '⚙️',
    'yaml': '⚙️', 'png': '🖼️', 'jpg': '🖼️', 'jpeg': '🖼️', 'gif': '🖼️',
    'svg': '🖼️', 'pdf': '📕', 'zip': '📦', 'tar': '📦', 'gz': '📦'
  };
  return iconMap[ext] || '📄';
}

async function openFileInModal(filePath) {
  try {
    const result = await window.fileSystem.readFile(filePath);
    if (result.error) {
      addMessage('assistant', `⚠️ Failed to read file: ${result.error}`);
      return;
    }

    showFileModal(filePath, result.content);
  } catch (e) {
    console.error('Failed to open file:', e);
    addMessage('assistant', `⚠️ Failed to open file: ${e.message}`);
  }
}

function showFileModal(filePath, content) {
  const fileName = filePath.split('/').pop();
  
  // Create modal if it doesn't exist
  let modal = document.getElementById('fileModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'fileModal';
    modal.className = 'file-modal';
    modal.innerHTML = `
      <div class="file-modal-content">
        <div class="file-modal-header">
          <div class="file-modal-title"></div>
          <button class="file-modal-close">×</button>
        </div>
        <div class="file-modal-body"></div>
      </div>
    `;
    document.body.appendChild(modal);

    // Add event listeners
    modal.querySelector('.file-modal-close').addEventListener('click', () => {
      modal.classList.remove('show');
    });
    
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('show');
      }
    });
  }

  // Update content
  modal.querySelector('.file-modal-title').textContent = fileName;
  modal.querySelector('.file-modal-body').textContent = content;
  modal.classList.add('show');
}

// Workspace event handlers
selectDirBtn.addEventListener('click', selectWorkspaceDirectory);

fileTreeEl.addEventListener('click', async (e) => {
  const fileItem = e.target.closest('.file-item');
  if (!fileItem) return;

  const filePath = fileItem.dataset.path;
  const isDirectory = fileItem.dataset.isDirectory === 'true';

  // Update selection
  fileTreeEl.querySelectorAll('.file-item').forEach(item => item.classList.remove('selected'));
  fileItem.classList.add('selected');
  selectedFile = filePath;

  if (!isDirectory) {
    // Open file for viewing
    await openFileInModal(filePath);
  }
});

// Initialize workspace on load
(function initWorkspace() {
  const savedWorkspace = localStorage.getItem('currentWorkspace');
  if (savedWorkspace) {
    currentWorkspace = savedWorkspace;
    updateWorkspaceInfo();
    loadFileTree();
  }
})();

// quick ping (console)
(async () => {
  try {
    const ping = await window.llm.generate({ system: '', prompt: 'ping', maxTokens: 8, temperature: 0 });
    console.log('LLM ping OK:', ping);
  } catch (e) {
    console.warn('LLM ping failed:', e);
  }
})();
