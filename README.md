# AI Chatbot - Local Desktop Application

A powerful, privacy-focused AI chatbot desktop application built with Electron that runs completely offline using local AI models. Features file management capabilities, multiple chat sessions, and a modern dark theme interface.

### IMPORTANT


## if you build and run this code it will not work withought the models in the models dir

the models i used are: Phi-3-mini-4k-instruct-q4.gguf
smollm2-360m-instruct-q8_0.gguf

the smol model is better for low low end computers.


## 🌟 Features

- **🔒 Privacy First**: Runs completely offline - no internet required after setup
- **🤖 Local AI Models**: Supports GGUF format models (Phi-3, SmolLM2, Llama, etc.)
- **📁 File Management**: AI can read, write, and manage files in your workspace
- **💬 Multiple Chats**: Organize conversations into separate chat sessions
- **🔄 Model Switching**: Switch between different AI models on the fly
- **🎨 Modern UI**: Clean, dark theme interface with responsive design
- **⚡ Fast & Efficient**: Optimized for local performance with context memory
- **🛠️ Tool Integration**: Visual feedback for AI file operations

## 🏗️ Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Renderer      │    │   Preload       │    │   Main Process  │
│   (renderer.js) │◄──►│   (preload.js)  │◄──►│   (main.js)     │
│                 │    │                 │    │                 │
│ • UI/UX         │    │ • Security      │    │ • LLM Engine    │
│ • Chat Logic    │    │ • IPC Bridge    │    │ • File System   │
│ • File Browser  │    │ • API Exposure  │    │ • Model Loading │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

## 📦 Dependencies

### Core Dependencies
- **[Electron](https://electronjs.org/)** `^31.0.0` - Desktop app framework
- **[node-llama-cpp](https://github.com/withcatai/node-llama-cpp)** `^3.13.0` - Local LLM inference engine

### Development Dependencies
- **[electron-builder](https://www.electron.build/)** `^24.0.0` - App packaging and distribution
- **[electron-rebuild](https://github.com/electron/electron-rebuild)** `^3.2.9` - Native module rebuilding

## 🚀 Installation

### Prerequisites
- **Node.js** 18+ and npm
- **Python** 3.8+ (for building native modules)
- **Build tools**:
  - Windows: Visual Studio Build Tools
  - macOS: Xcode Command Line Tools
  - Linux: build-essential, make, g++

### Step 1: Clone the Repository
```bash
git clone https://github.com/yourusername/ai-chatbot.git
cd ai-chatbot
```

### Step 2: Install Dependencies
```bash
npm install
```

### Step 3: Download AI Models
Create a `models` directory and download GGUF format models:

```bash
mkdir models
cd models

# Example: Download Phi-3 Mini (recommended for most users)
wget https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/Phi-3-mini-4k-instruct-q4.gguf

# Example: Download SmolLM2 (lighter, faster)
wget https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf
```

**Popular Model Options:**
- **Phi-3 Mini 4K** (3.8GB) - Best balance of quality and performance
- **SmolLM2 360M** (390MB) - Ultra-fast, great for basic tasks
- **Llama-3.2-3B** (2GB) - High quality, moderate size
- **Qwen2.5-7B** (4.4GB) - Excellent for coding and complex tasks

### Step 4: Configure Default Model
Edit `main.js` line 57 to set your preferred default model:
```javascript
const modelFile = 'Phi-3-mini-4k-instruct-q4.gguf';  // Change this
```

### Step 5: Run the Application
```bash
# Recommended: Run with sandbox disabled (prevents common Linux issues)
ELECTRON_DISABLE_SANDBOX=1 npm start

# Alternative: Standard run command
npm start
```

## 🎯 Usage

### Basic Chat
1. **Start a conversation**: Type your message and press `Ctrl+Enter` or click Send
2. **Adjust settings**: Modify temperature (creativity) and max tokens (response length)
3. **System prompts**: Customize the AI's behavior with system instructions

### File Management
The AI can work with files using these commands:
- `READ_FILE("filename.txt")` - Read file contents
- `WRITE_FILE("filename.txt", "content")` - Create or modify files
- `DELETE_FILE("filename.txt")` - Remove files
- `CREATE_DIR("folder-name")` - Create directories
- `MOVE_FILE("old.txt", "new.txt")` - Move/rename files

**Example conversation:**
```
User: Create a Python hello world script
AI: WRITE_FILE("hello.py", "print('Hello, World!')")

I've created a simple Python hello world script for you.
```

### Workspace Management
1. **Select workspace**: Click the folder icon to choose a working directory
2. **Browse files**: Use the file tree to navigate and view files
3. **File operations**: AI can read, create, and modify files in your workspace

### Multiple Chats
- **New chat**: Click the `+` button to start a fresh conversation
- **Switch chats**: Click on any chat in the sidebar to switch
- **Delete chats**: Hover over a chat and click the `×` button

### Model Switching
1. **Select model**: Choose from the dropdown in the sidebar
2. **Switch**: Click "Switch Model" button
3. **Wait**: Model loading may take a few moments

## 🛠️ Development

### Project Structure
```
ai-chatbot/
├── main.js              # Main process - LLM engine, file system, IPC
├── preload.js           # Security bridge between main and renderer
├── renderer.js          # Renderer process - UI logic and interactions
├── index.html           # Application UI structure and styling
├── package.json         # Dependencies and build configuration
├── models/              # AI model files (GGUF format)
│   ├── Phi-3-mini-4k-instruct-q4.gguf
│   └── smollm2-360m-instruct-q8_0.gguf
└── README.md           # This file
```

### Key Components

#### Main Process (`main.js`)
- **LLM Management**: Loads and manages AI models using node-llama-cpp
- **File Operations**: Secure file system access for AI tools
- **IPC Handlers**: Communication bridge with renderer process
- **Model Switching**: Dynamic model loading and resource management

#### Renderer Process (`renderer.js`)
- **Chat Interface**: Message display, input handling, UI updates
- **Tool Execution**: Parses and executes AI file operations
- **State Management**: Chat history, workspace, and settings persistence
- **File Browser**: Workspace navigation and file preview

#### Preload Script (`preload.js`)
- **Security Layer**: Exposes safe APIs to renderer process
- **IPC Bridge**: Connects renderer to main process capabilities
- **Context Isolation**: Maintains security boundaries

### Building for Distribution

#### Prerequisites for Cross-Platform Builds
When building for Windows from a Linux system, you need to install Windows binaries:

```bash
# Install Windows binaries (required for cross-platform builds)
npm install @node-llama-cpp/win-x64 --force

# Install additional Windows binaries if needed
npm install @node-llama-cpp/win-arm64 --force  # For ARM64 Windows
```

#### Linux AppImage
```bash
# Clean previous builds
rm -rf dist

# Build Linux AppImage
npm run build:linux
```

#### Windows Portable
```bash
# Clean previous builds  
rm -rf dist

# Ensure Windows binaries are installed
npm install @node-llama-cpp/win-x64 --force

# Build Windows portable executable
npm run build:win
```

The built applications will be in the `dist/` directory:
- Linux: `dist/reactnativechatbot-1.0.0.AppImage` 
- Windows: `dist/win-unpacked/reactnativechatbot.exe` and `dist/reactnativechatbot 1.0.0.exe`

#### Build Notes
- **Linux builds**: Include custom `AppRun` script to fix sandbox issues
- **Windows builds**: Use portable target to avoid installer size limits (8GB+ with models)
- **Cross-platform**: The `--force` flag is required when installing platform-specific binaries from a different OS

### Performance Tuning

#### Context Size
Adjust context size in `main.js` based on your model:
```javascript
context = await model.createContext({
  contextSize: 4096,  // Increase for longer conversations
  threads: Math.max(2, os.cpus().length - 1)
});
```

#### Memory Usage
- **Smaller models**: SmolLM2 (390MB RAM)
- **Balanced**: Phi-3 Mini (2-4GB RAM)
- **High quality**: Llama-3.2-3B (4-8GB RAM)

## 🔧 Troubleshooting

### Model Loading Issues
**Problem**: "Model file not found" error
**Solution**: 
1. Verify model file is in `models/` directory
2. Check filename matches `main.js` configuration
3. Ensure file isn't corrupted (re-download if needed)

### Installation Problems
**Problem**: Native module build failures
**Solution**:
```bash
# Clear cache and rebuild
rm -rf node_modules package-lock.json
npm install
npm run electron-rebuild
```

### Performance Issues
**Problem**: Slow response times
**Solutions**:
1. Use smaller/quantized models (Q4, Q8)
2. Reduce context size for your model
3. Lower max tokens for shorter responses
4. Close other memory-intensive applications

### Linux Sandbox Errors
**Problem**: Sandbox/setuid errors on Linux
**Solution**: The app automatically disables sandboxing, but you can also run:
```bash
npx electron . --no-sandbox
```

### Windows "nobinaryfounderror" Issues
**Problem**: Windows executable fails with "nobinaryfounderror" when running
**Root Cause**: Windows build contains only Linux binaries instead of Windows binaries for node-llama-cpp
**Solution**:
```bash
# Install Windows binaries before building
npm install @node-llama-cpp/win-x64 --force

# Clean and rebuild
rm -rf dist
npm run build:win
```

### Cross-Platform Build Issues
**Problem**: Building for Windows from Linux fails or produces non-functional executables
**Solutions**:
1. **Install target platform binaries**:
   ```bash
   # For Windows builds from Linux
   npm install @node-llama-cpp/win-x64 --force
   npm install @node-llama-cpp/win-arm64 --force  # If targeting ARM64
   ```
2. **Verify binary installation**:
   ```bash
   ls node_modules/@node-llama-cpp/
   # Should show both linux-* and win-* directories
   ```
3. **Clean builds between platforms**:
   ```bash
   rm -rf dist
   npm run build:win  # or build:linux
   ```

## 🤝 Contributing

We welcome contributions! Here's how to get started:

1. **Fork the repository**
2. **Create a feature branch**: `git checkout -b feature/amazing-feature`
3. **Make your changes** and add tests if applicable
4. **Commit your changes**: `git commit -m 'Add amazing feature'`
5. **Push to the branch**: `git push origin feature/amazing-feature`
6. **Open a Pull Request**

### Development Guidelines
- Follow existing code style and commenting patterns
- Add JSDoc comments for new functions
- Test with multiple models before submitting
- Update README if adding new features

### Bug Reports
When reporting bugs, please include:
- Operating system and version
- Node.js and Electron versions
- AI model being used
- Steps to reproduce the issue
- Console error messages

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- **[node-llama-cpp](https://github.com/withcatai/node-llama-cpp)** - Excellent local LLM inference
- **[Electron](https://electronjs.org/)** - Cross-platform desktop app framework
- **[Hugging Face](https://huggingface.co/)** - AI model hosting and community
- **Model creators**: Microsoft (Phi-3), Hugging Face (SmolLM2), Meta (Llama), and others

## 🔗 Links

- **Documentation**: [GitHub Wiki](https://github.com/yourusername/ai-chatbot/wiki)
- **Issues**: [GitHub Issues](https://github.com/yourusername/ai-chatbot/issues)
- **Discussions**: [GitHub Discussions](https://github.com/yourusername/ai-chatbot/discussions)
- **Releases**: [GitHub Releases](https://github.com/yourusername/ai-chatbot/releases)

## 📈 Roadmap

- [ ] **Streaming responses** - Real-time text generation
- [ ] **Plugin system** - Extensible tool capabilities
- [ ] **Conversation export** - Export chats to various formats
- [ ] **Voice integration** - Text-to-speech and speech-to-text
- [ ] **Custom themes** - User-customizable UI themes
- [ ] **Model marketplace** - Easy model discovery and installation

---

**Made with ❤️ for the open-source AI community**
