// Runs the browser test suite against the Microsoft Edge build of the extension (wxt build -b edge).
//
// Edge is built on Chromium, and WXT's Edge target produces the same Manifest V3 package as Chrome's (the manifests are
// identical). This script builds that package in test mode and runs the whole suite against it, so Edge-specific packaging
// (output folder, zip) is exercised. The browser that runs the tests is Playwright's Chromium: it is the same engine as Edge, but
// it is NOT Microsoft Edge itself. To run it in Edge on a machine that has it, set SENDSURE_CHANNEL=msedge.
import { spawnSync } from 'node:child_process';

const run = (cmd, args, env = {}) => spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } }).status ?? 1;

if (run('npx', ['wxt', 'build', '-b', 'edge', '--mode', 'e2e'])) process.exit(1);
process.exit(run('npx', ['playwright', 'test', '--project=default', ...process.argv.slice(2)], { SENDSURE_EXT: '.output/edge-mv3-e2e' }));
