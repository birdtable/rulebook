import type { ReactElement } from 'react';

export function Row({ item }: { item: ReactElement }) {
  return <li>{item}</li>;
}
