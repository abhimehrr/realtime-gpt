# npm Commands Reference

## Available Scripts

All scripts are configured in `package.json`. Run them with `npm run <script-name>`.

### Development

#### `npm run dev`
Start development server with automatic reloading on file changes.

```powershell
npm run dev
```

**Features:**
- Hot reload on file changes
- Full error messages in console
- Source maps for debugging
- Watches `src/` and `.env` files

**Output:**
```
🚀 Server running at http://localhost:3000
📊 Health check: http://localhost:3000/health
🎤 Realtime API endpoint: ws://localhost:3000
```

---

### Production Build

#### `npm run build`
Compile TypeScript to JavaScript for production.

```powershell
npm run build
```

**Output:**
- Creates `dist/` folder with compiled JavaScript
- Generates source maps
- Optimizes for production

**What it does:**
- Compiles TypeScript files
- Outputs to `dist/` directory
- Creates `.js.map` files for debugging
- Preserves type declarations

---

### Production Execution

#### `npm start`
Run the production-compiled server.

```powershell
npm start
```

**Usage:**
First compile with `npm run build`, then run `npm start`.

```powershell
npm run build
npm start
```

---

### Type Checking

#### `npx tsc --noEmit`
Check TypeScript types without compiling.

```powershell
npx tsc --noEmit
```

**Use when:**
- You want to verify types without building
- Running in CI/CD pipeline
- Quick validation before commit

---

## Common Workflows

### Development Workflow

```powershell
# 1. Install dependencies (first time only)
npm install

# 2. Start development server
npm run dev

# 3. Make changes to code
# → Server auto-reloads with your changes

# 4. Test in browser at http://localhost:3000
```

---

### Production Deployment

```powershell
# 1. Install dependencies
npm install

# 2. Type check code
npx tsc --noEmit

# 3. Build for production
npm run build

# 4. Start production server
npm start
```

---

### CI/CD Pipeline

```powershell
# Check types
npx tsc --noEmit

# Build
npm run build

# Run tests (if you add them)
npm test

# Deploy
npm start
```

---

## Environment Setup

### First Time Setup

```powershell
# 1. Navigate to project
cd a:\Office\realtime

# 2. Install dependencies
npm install

# 3. Create .env file
Copy-Item .env.example .env

# 4. Edit .env with your credentials
notepad .env

# 5. Start development server
npm run dev

# 6. Open in browser
Start-Process http://localhost:3000
```

---

## Troubleshooting npm

### Issue: "npm: The term 'npm' is not recognized"

**Solution:** Install Node.js from https://nodejs.org/

Then verify:
```powershell
npm --version
node --version
```

---

### Issue: "Cannot find module 'express'"

**Solution:** Install dependencies

```powershell
npm install
```

This reads `package.json` and installs all listed dependencies.

---

### Issue: "Port 3000 is already in use"

**Solution 1:** Use different port
```powershell
# Edit .env
$env:PORT = 3001
npm run dev
```

**Solution 2:** Kill process on port 3000
```powershell
netstat -ano | findstr :3000
taskkill /PID <PID> /F
npm run dev
```

---

### Issue: "tsc: The term 'tsc' is not recognized"

**Solution:** Use npx to run globally installed tools
```powershell
npx tsc --version
npx tsc --noEmit
```

---

## Package Management

### Install All Dependencies

```powershell
npm install
```

Creates `node_modules/` folder and `package-lock.json`.

---

### Install a New Package

```powershell
npm install package-name

# Install as dev dependency
npm install --save-dev package-name

# Install specific version
npm install package-name@1.2.3
```

---

### Update All Dependencies

```powershell
npm update
```

Updates all packages to latest compatible version.

---

### Check Outdated Packages

```powershell
npm outdated
```

Shows which packages have newer versions available.

---

### Remove a Package

```powershell
npm uninstall package-name
```

---

### List Installed Packages

```powershell
npm list
npm list --depth=0  # Top-level only
```

---

## Cleaning Up

### Clear npm Cache

```powershell
npm cache clean --force
```

### Remove Dependencies

```powershell
Remove-Item node_modules -Recurse -Force
Remove-Item package-lock.json
npm install
```

### Clean Build

```powershell
Remove-Item dist -Recurse -Force
npm run build
```

---

## Advanced Commands

### Run Custom npm Scripts

Add custom scripts in `package.json`:

```json
{
  "scripts": {
    "dev": "ts-node-dev --respawn --transpile-only --watch \"src,.env\" src/server.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "lint": "eslint src/**/*.ts",
    "test": "jest",
    "format": "prettier --write src/**/*.ts"
  }
}
```

Then run with:
```powershell
npm run <script-name>
```

---

### View npm Configuration

```powershell
npm config list
npm config list --global
```

---

### Set npm Configuration

```powershell
npm config set registry https://registry.npmjs.org/
npm config set prefix "C:\npm"
```

---

## Security

### Audit Dependencies

```powershell
npm audit
```

Check for security vulnerabilities.

### Fix Security Issues

```powershell
npm audit fix
npm audit fix --force  # Force breaking changes if needed
```

---

## Performance Tips

### Install Faster

Use `npm ci` instead of `npm install` in CI/CD:
```powershell
npm ci
```

Much faster and more reliable for automation.

---

### Shallow Install

Skip optional dependencies:
```powershell
npm install --no-optional
```

---

## Useful Shortcuts

| Command | What it does |
|---------|------------|
| `npm i` | Short for `npm install` |
| `npm start` | Run start script |
| `npm run dev` | Run dev script |
| `npm test` | Run test script |
| `npm ls` | List dependencies |
| `npm outdated` | Show outdated packages |
| `npm audit` | Security check |
| `npm cache clean` | Clear cache |

---

## npm Scripts in This Project

### What Each Script Does

| Script | Command | Purpose |
|--------|---------|---------|
| `dev` | `ts-node-dev ...` | Auto-reloading development server |
| `build` | `tsc` | Compile TypeScript to JavaScript |
| `start` | `node dist/index.js` | Run production server |

---

## Workflow Examples

### Quick Testing

```powershell
# 1. Start dev server
npm run dev

# 2. In another terminal, test health endpoint
Invoke-WebRequest http://localhost:3000/health

# 3. Test in browser
Start-Process http://localhost:3000
```

---

### Building for Deployment

```powershell
# 1. Verify code quality
npx tsc --noEmit

# 2. Build
npm run build

# 3. Verify build succeeded
Test-Path dist/server.js

# 4. Start server
npm start
```

---

### Docker Build

Add to Dockerfile:
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build
CMD ["npm", "start"]
```

Build and run:
```powershell
docker build -t realtime-chat .
docker run -p 3000:3000 realtime-chat
```

---

## Git Workflow with npm

```powershell
# Clone project
git clone <repo>

# Install dependencies
npm install

# Make changes
# ... edit files ...

# Verify changes
npm run build
npx tsc --noEmit

# Commit and push
git add .
git commit -m "message"
git push
```

---

## Help & Documentation

### npm Help

```powershell
npm help
npm help install
npm help run
```

### Package Help

```powershell
npm info express
npm search keyword
```

---

## Summary of Common Commands

```powershell
# Setup
npm install

# Development
npm run dev

# Production
npm run build
npm start

# Maintenance
npm audit
npm audit fix
npm update

# Debugging
npx tsc --noEmit
npm ls
```

---

**All commands are ready to use. Start with `npm install` to get going!** 🚀
