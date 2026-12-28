const { spawn } = require('node:child_process');
const path = require('node:path');

// Some shells set this for their own Node processes. Electron inherits it and
// then starts as plain Node, which leaves Electron APIs such as `protocol`
// undefined. Always clear it for both the dev server and desktop process.
const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const projectRoot = path.resolve(__dirname, '..');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [viteCli, '--host', '127.0.0.1'], {
  cwd: projectRoot,
  env: childEnv,
  stdio: 'inherit',
});

let electron;
let shuttingDown = false;

function stopVite() {
  if (vite && vite.exitCode === null) vite.kill();
}

async function waitForVite() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (vite.exitCode !== null) throw new Error('Vite exited before it was ready.');
    try {
      const response = await fetch('http://127.0.0.1:5173/');
      if (response.ok) return;
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Vite did not become ready on port 5173.');
}

async function start() {
  await waitForVite();
  const electronPath = require('electron');
  electron = spawn(electronPath, ['.'], {
    cwd: projectRoot,
    env: childEnv,
    stdio: 'inherit',
  });

  electron.on('error', (error) => {
    console.error('Could not start Electron:', error.message);
    stopVite();
    process.exitCode = 1;
  });
  electron.on('close', (code) => {
    shuttingDown = true;
    stopVite();
    process.exitCode = code ?? 1;
  });
}

vite.on('error', (error) => {
  console.error('Could not start Vite:', error.message);
  process.exitCode = 1;
});

vite.on('close', (code) => {
  if (!shuttingDown && electron && electron.exitCode === null) electron.kill();
  if (!shuttingDown && code !== 0) process.exitCode = code ?? 1;
});

process.on('SIGINT', () => {
  shuttingDown = true;
  if (electron && electron.exitCode === null) electron.kill();
  stopVite();
});

process.on('SIGTERM', () => {
  shuttingDown = true;
  if (electron && electron.exitCode === null) electron.kill();
  stopVite();
});

start().catch((error) => {
  console.error(error.message);
  stopVite();
  process.exitCode = 1;
});
