/* eslint-env node */
'use strict';

const { spawn, execSync } = require('child_process');
const net = require('net');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IS_WIN = process.platform === 'win32';
const NPM_CMD = IS_WIN ? 'npm.cmd' : 'npm';

const args = new Set(process.argv.slice(2));
const skipAndroid = args.has('--no-android');
const skipMongo = args.has('--no-mongo');

const COLORS = {
  reset: '\x1b[0m',
  mongo: '\x1b[32m',
  backend: '\x1b[36m',
  'web-admin': '\x1b[35m',
  metro: '\x1b[33m',
  android: '\x1b[34m',
  dev: '\x1b[1m',
};

const children = new Set();
let shuttingDown = false;

function log(tag, message, isError = false) {
  const color = COLORS[tag] || '';
  const prefix = `${color}[${tag}]${COLORS.reset}`;
  const stream = isError ? process.stderr : process.stdout;
  const lines = String(message).replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    if (line.length > 0) {
      stream.write(`${prefix} ${line}\n`);
    }
  }
}

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function waitForPort(port, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (shuttingDown) {
      return false;
    }
    if (await isPortOpen(port)) {
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  log('dev', `Het thoi gian cho ${label} (cong ${port}).`, true);
  return false;
}

function spawnCrossPlatform(command, cmdArgs, cwd) {
  if (IS_WIN) {
    return spawn([command, ...cmdArgs].join(' '), {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
  }
  return spawn(command, cmdArgs, {
    cwd,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
}

function runSyncOrSpawn(tag, command, cmdArgs, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawnCrossPlatform(command, cmdArgs, cwd);
    children.add(child);
    child.stdout.on('data', chunk => log(tag, chunk));
    child.stderr.on('data', chunk => log(tag, chunk, true));
    child.on('error', err => {
      children.delete(child);
      reject(err);
    });
    child.on('exit', code => {
      children.delete(child);
      resolve(code ?? 0);
    });
  });
}

function startService(tag, command, cmdArgs, cwd) {
  log(tag, `Khoi dong: ${command} ${cmdArgs.join(' ')}`);
  const child = spawnCrossPlatform(command, cmdArgs, cwd);
  children.add(child);

  child.stdout.on('data', chunk => log(tag, chunk));
  child.stderr.on('data', chunk => log(tag, chunk, true));
  child.on('error', err => {
    log(tag, `Loi khoi chay: ${err.message}`, true);
  });
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!shuttingDown) {
      log(
        tag,
        `Da dung (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`,
        code !== 0,
      );
    }
  });
  return child;
}

function killTree(child) {
  if (!child || !child.pid) {
    return;
  }
  if (IS_WIN) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // Process may already have exited.
    }
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // Process may already have exited.
    }
  }
}

function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  log('dev', 'Dang tat tat ca dich vu...');
  for (const child of children) {
    killTree(child);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function ensureMongo() {
  if (skipMongo) {
    log('mongo', 'Bo qua khoi dong MongoDB (--no-mongo).');
    return true;
  }
  if (await isPortOpen(27017)) {
    log('mongo', 'MongoDB da chay san o 127.0.0.1:27017.');
    return true;
  }
  log('mongo', 'Dang bat MongoDB bang Docker Compose...');
  try {
    const code = await runSyncOrSpawn(
      'mongo',
      'docker',
      ['compose', 'up', '-d', 'mongo'],
      ROOT,
    );
    if (code !== 0) {
      log(
        'mongo',
        'Khong bat duoc MongoDB. Hay kiem tra Docker Desktop da chay chua (hoac dung --no-mongo neu dung Atlas).',
        true,
      );
      return false;
    }
  } catch (err) {
    log('mongo', `Khong goi duoc docker: ${err.message}`, true);
    return false;
  }

  return waitForPort(27017, 45000, 'MongoDB');
}

async function printStatusSummary() {
  const [mongoUp, backendUp, webUp, metroUp] = await Promise.all([
    isPortOpen(27017),
    isPortOpen(3000),
    isPortOpen(5173),
    isPortOpen(8081),
  ]);
  const state = (up, port, url) =>
    up ? `đang chạy ở cổng ${port} -> ${url}` : `chưa sẵn sàng (cổng ${port})`;

  const lines = [
    '',
    '============================================================',
    'StudySpace đã khởi động:',
    `  1. MongoDB   ${state(mongoUp, 27017, 'mongodb://127.0.0.1:27017/studyspace')}`,
    `  2. Backend   ${state(backendUp, 3000, 'http://localhost:3000/api/v1 (Docs: http://localhost:3000/api/docs)')}`,
    `  3. Web Admin ${state(webUp, 5173, 'http://localhost:5173')}`,
    `  4. Metro App ${state(metroUp, 8081, 'http://localhost:8081')}`,
    '============================================================',
    '',
  ];
  process.stdout.write(`${COLORS.dev}${lines.join('\n')}${COLORS.reset}`);
}

async function main() {
  log('dev', 'Khoi dong toan bo StudySpace (MongoDB + Backend + Web Admin + App)...');
  log('dev', 'Nhan Ctrl+C de tat tat ca.');

  const mongoReady = await ensureMongo();
  if (!mongoReady) {
    process.exit(1);
  }

  startService('backend', NPM_CMD, ['run', 'start:dev'], path.join(ROOT, 'backend'));
  startService('web-admin', NPM_CMD, ['run', 'dev'], path.join(ROOT, 'web-admin'));
  startService('metro', NPM_CMD, ['start'], ROOT);

  const backendReadyPromise = waitForPort(3000, 60000, 'Backend');
  const webReadyPromise = waitForPort(5173, 60000, 'Web Admin');
  const metroReadyPromise = waitForPort(8081, 60000, 'Metro');

  if (skipAndroid) {
    log('android', 'Bo qua build Android (--no-android).');
    await Promise.all([backendReadyPromise, webReadyPromise, metroReadyPromise]);
    if (!shuttingDown) {
      await printStatusSummary();
    }
    return;
  }

  log('android', 'Dang cho Metro (cong 8081) san sang truoc khi chay App Android...');
  const metroReady = await metroReadyPromise;
  if (shuttingDown) {
    return;
  }
  if (!metroReady) {
    log('android', 'Metro chua len kip, ban co the chay thu cong: npm run android', true);
    await Promise.all([backendReadyPromise, webReadyPromise]);
    if (!shuttingDown) {
      await printStatusSummary();
    }
    return;
  }

  const androidCode = await runSyncOrSpawn(
    'android',
    NPM_CMD,
    ['run', 'android', '--', '--no-packager'],
    ROOT,
  );
  if (shuttingDown) {
    return;
  }
  if (androidCode !== 0) {
    log('android', `Build/chay Android ket thuc voi ma loi ${androidCode}.`, true);
  } else {
    // Forward Backend port 3000 for physical Android devices connected via USB.
    try {
      const revCode = await runSyncOrSpawn(
        'android',
        'adb',
        ['reverse', 'tcp:3000', 'tcp:3000'],
        ROOT,
      );
      if (revCode === 0) {
        log('android', 'Da mo cong USB adb reverse tcp:3000 -> tcp:3000.');
      }
    } catch {
      // Ignore if adb is not in PATH or multiple devices are attached.
    }
  }

  await Promise.all([backendReadyPromise, webReadyPromise]);
  if (!shuttingDown) {
    await printStatusSummary();
  }
}

main().catch(err => {
  log('dev', err && err.stack ? err.stack : String(err), true);
  shutdown();
});
