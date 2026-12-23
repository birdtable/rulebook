import { execFileSync } from 'node:child_process';

export function init(folder: string): void {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  execFileSync('git', ['init'], { cwd: folder, env });
}
