import { Children, type ReactNode } from 'react';

export function List({ children }: { children: ReactNode }) {
  return <ul>{Children.forEach(children, () => {})}</ul>;
}
