import { useState } from "react";
export function Box({ on }: { on: boolean }) {
  if (!on) return null;
  const [n] = useState(0);
  return <p>{n}</p>;
}
