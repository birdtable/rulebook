import { createRef } from 'react';

export function Field() {
  const ref = createRef<HTMLInputElement>();
  return <input ref={ref} />;
}
