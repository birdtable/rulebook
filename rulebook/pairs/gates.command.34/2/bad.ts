import { execFileSync } from 'node:child_process';

export function init(folder: string): void {
  execFileSync('git', ['init'], { cwd: folder });
}
