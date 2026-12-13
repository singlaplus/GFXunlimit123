const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  buildStartupPlan,
  isBrowserslistUpdateDue,
  runQuarterlyBrowserslistUpdate,
} = require('../startup/bootstrap');
const {
  findWindowsToolExecutable,
  getWindowsFfprobePaths,
  getWindowsToolPaths,
} = require('../services/windowsToolPaths');

test('buildStartupPlan installs missing Windows image tools but does not install DB or cache services', () => {
  const plan = buildStartupPlan({
    platform: 'win32',
    nodeModulesPresent: true,
    ghostscriptDetected: false,
    imagemagickDetected: false,
    postgresqlDetected: false,
    redisDetected: false,
    sharpDetected: true,
    psdLibraryDetected: true,
  });

  assert.equal(plan.platform, 'win32');
  assert.deepEqual(plan.missingSystemTools, [
    'Ghostscript',
    'ImageMagick',
  ]);
  assert.ok(plan.actions.some((action) => action.type === 'install-ghostscript'));
  assert.ok(plan.actions.some((action) => action.type === 'install-imagemagick'));
  assert.equal(plan.actions.some((action) => action.type === 'install-postgresql'), false);
  assert.equal(plan.actions.some((action) => action.type === 'install-redis'), false);
  assert.ok(plan.actions.some((action) => action.type === 'start-server'));
});

test('buildStartupPlan does not reinstall detected Windows image tools', () => {
  const plan = buildStartupPlan({
    platform: 'win32',
    nodeModulesPresent: true,
    ghostscriptDetected: true,
    imagemagickDetected: true,
    postgresqlDetected: false,
    redisDetected: false,
    sharpDetected: true,
    psdLibraryDetected: true,
  });

  assert.equal(plan.actions.some((action) => action.type === 'install-ghostscript'), false);
  assert.equal(plan.actions.some((action) => action.type === 'install-imagemagick'), false);
  assert.equal(plan.actions.some((action) => action.type === 'install-redis'), false);
});

test('buildStartupPlan still installs missing backend npm packages', () => {
  const plan = buildStartupPlan({
    platform: 'win32',
    nodeModulesPresent: false,
    ghostscriptDetected: true,
    imagemagickDetected: true,
    postgresqlDetected: true,
    redisDetected: true,
    sharpDetected: true,
    psdLibraryDetected: true,
  });

  assert.ok(plan.actions.some((action) => action.type === 'npm-install'));
});

test('Windows tool detection searches versioned install directories', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-tool-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const programFiles = path.join(root, 'Program Files');
  fs.mkdirSync(path.join(programFiles, 'gs', 'gs10.08.0'), { recursive: true });
  fs.mkdirSync(path.join(programFiles, 'ImageMagick-7.1.2-Q16'), { recursive: true });
  fs.mkdirSync(path.join(programFiles, 'PostgreSQL', '18'), { recursive: true });

  assert.ok(getWindowsToolPaths('ghostscript', { ProgramFiles: programFiles })
    .includes(path.join(programFiles, 'gs', 'gs10.08.0', 'bin', 'gswin64c.exe')));
  assert.ok(getWindowsToolPaths('imagemagick', { ProgramFiles: programFiles })
    .includes(path.join(programFiles, 'ImageMagick-7.1.2-Q16', 'magick.exe')));
  assert.ok(getWindowsToolPaths('postgresql', { ProgramFiles: programFiles })
    .includes(path.join(programFiles, 'PostgreSQL', '18', 'bin', 'psql.exe')));
});

test('Windows tool detection selects an installed versioned executable', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-installed-tool-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'gs', 'gs10.08.0', 'bin', 'gswin64c.exe');
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(executable, '');

  assert.equal(
    findWindowsToolExecutable('ghostscript', { ProgramFiles: root }),
    executable
  );
});

test('Windows FFprobe detection finds the executable paired with the selected FFmpeg package', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-ffprobe-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ffmpegDirectory = path.join(
    root,
    'Microsoft', 'WinGet', 'Packages',
    'Gyan.FFmpeg.Shared_Winget',
    'ffmpeg-7.1.1', 'bin'
  );
  const ffprobePath = path.join(ffmpegDirectory, 'ffprobe.exe');
  fs.mkdirSync(ffmpegDirectory, { recursive: true });
  fs.writeFileSync(path.join(ffmpegDirectory, 'ffmpeg.exe'), '');
  fs.writeFileSync(ffprobePath, '');

  assert.ok(getWindowsFfprobePaths({ LOCALAPPDATA: root }).includes(ffprobePath));
});

test('Browserslist update runs only after the 90-day interval', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browserslist-update-due-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const markerFile = path.join(root, 'update.json');
  const now = new Date('2026-12-13T00:00:00.000Z');

  assert.equal(isBrowserslistUpdateDue({ now, markerFile }), true);
  fs.writeFileSync(markerFile, JSON.stringify({ lastSuccessAt: '2026-09-15T00:00:00.000Z' }));
  assert.equal(isBrowserslistUpdateDue({ now, markerFile }), false);
  fs.writeFileSync(markerFile, JSON.stringify({ lastSuccessAt: '2026-09-13T00:00:00.000Z' }));
  assert.equal(isBrowserslistUpdateDue({ now, markerFile }), true);
});

test('quarterly Browserslist update runs database update and frontend build once', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browserslist-update-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const markerFile = path.join(root, 'update.json');
  const frontendDir = path.join(root, 'frontend');
  const commands = [];
  const commandRunner = (command, args, options) => {
    commands.push({ command, args, options });
    return { ok: true, status: 0, stdout: '', stderr: '' };
  };
  const now = new Date('2026-12-13T00:00:00.000Z');

  const result = runQuarterlyBrowserslistUpdate({
    now,
    markerFile,
    frontendDir,
    commandRunner,
  });

  assert.equal(result.status, 'updated');
  assert.deepEqual(commands.map(({ command, args }) => [command, args]), [
    ['npx', ['--yes', 'update-browserslist-db@latest']],
    ['npm', ['run', 'build']],
  ]);
  assert.equal(commands.every(({ options }) => options.cwd === frontendDir), true);
  assert.equal(fs.existsSync(markerFile), true);

  const skipped = runQuarterlyBrowserslistUpdate({
    now: new Date('2026-12-20T00:00:00.000Z'),
    markerFile,
    frontendDir,
    commandRunner,
  });
  assert.equal(skipped.status, 'skipped');
  assert.equal(commands.length, 2);
});
