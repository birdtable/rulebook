import { useState } from "react";
export function Count() {
  const [count, update] = useState(0);
  return <button type="button" onClick={() => update(1)}>{count}</button>;
}
