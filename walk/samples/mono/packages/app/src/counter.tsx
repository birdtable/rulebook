import { useState } from "react";

export function Counter({ step }: { readonly step: number }) {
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
