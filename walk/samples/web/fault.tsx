import { type ReactElement, useState } from "react";

export function Counter({ step }: { readonly step: number }): ReactElement | null {
  if (step === 0) return null;
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setCount(count + step);
      }}
    >
      {count}
    </button>
  );
}
