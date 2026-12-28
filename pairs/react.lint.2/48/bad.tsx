import { flushSync } from 'react-dom';

export function save(commit: () => void) {
  flushSync(commit);
}
