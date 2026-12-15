// Builds the website with the console pointed at the test harness's fake Supabase, then runs the browser tests
// in the "site" Playwright project. Cross-platform replacement for `VAR=x npm run …`.
import { spawnSync } from 'node:child_process';

const env = { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:5198/supabase', VITE_SUPABASE_ANON_KEY: 'sb_publishable_testkey' };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run('npm', ['run', 'site:build']);
run('npx', ['playwright', 'test', '--project=site', ...process.argv.slice(2)]);
