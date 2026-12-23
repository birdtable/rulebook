import { cloneElement, type ReactElement } from 'react';

export function Row({ item }: { item: ReactElement }) {
  return <li>{cloneElement(item)}</li>;
}
