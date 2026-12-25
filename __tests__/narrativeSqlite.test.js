const { spawnSync } = require('child_process');
const path = require('path');

test('narrative schema and repositories on fresh and empty upgraded SQLite databases', () => {
  const result = spawnSync(process.execPath, ['--experimental-sqlite', path.join(__dirname, '../scripts/test-narrative-sqlite.cjs')], {
    encoding: 'utf8',
    timeout: 60000,
  });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('SQLite narrative checks passed');
}, 65000);
