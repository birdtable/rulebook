import type { Ref } from 'react';

export function Field({ ref }: { ref: Ref<HTMLInputElement> }) {
  return <input ref={ref} />;
}
