import { readFileSync, writeFileSync } from 'node:fs';

/** Reads KEY=value lines from .env (no expansion). Missing file → {}. */
export function loadDotEnv(file = '.env'): Record<string, string> {
  try {
    const out: Record<string, string> = {};
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) out[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, '$2');
    }
    return out;
  } catch {
    return {};
  }
}

/** Sets KEY=value in .env in place (appends if absent), keeping every other line and comment as is. */
export function setDotEnv(updates: Record<string, string>, file = '.env'): void {
  const lines = readFileSync(file, 'utf8').split('\n');
  for (const [k, v] of Object.entries(updates)) {
    const i = lines.findIndex((l) => new RegExp(`^\\s*${k}\\s*=`).test(l));
    if (i >= 0) lines[i] = `${k}=${v}`;
    else lines.splice(lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`);
  }
  writeFileSync(file, lines.join('\n'));
}
