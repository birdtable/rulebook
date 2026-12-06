import { useState } from "react";
export function Box({ on }: { on: boolean }) {
  const [n] = useState(0);
  return on ? <p>{n}</p> : null;
}
