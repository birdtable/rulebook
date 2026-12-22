import { useState } from "react";
export function Count({ start }: { start: number }) {
  const [n] = useState(start);
  return <p>{n}</p>;
}
