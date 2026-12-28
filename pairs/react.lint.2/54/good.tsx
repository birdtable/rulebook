import { useEffect } from 'react';

export function Panel({ load }: { load: (signal: AbortSignal) => void }) {
  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal);
    return () => {
      abort.abort();
    };
  }, [load]);
  return <div />;
}
