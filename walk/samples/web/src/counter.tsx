import { useState } from "react";
import type { ReactElement } from "react";

export function Counter({ step }: { readonly step: number }): ReactElement {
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
