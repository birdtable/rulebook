import { useRef } from 'react';

export function Field() {
  const ref = useRef<HTMLInputElement>(null);
  return <input ref={ref} />;
}
