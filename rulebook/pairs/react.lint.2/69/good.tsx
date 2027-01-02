import { useState } from "react";
export function Count() {
  const [count, setCount] = useState(0);
  return <button type="button" onClick={() => setCount(1)}>{count}</button>;
}
