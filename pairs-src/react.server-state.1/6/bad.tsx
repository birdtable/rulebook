import { useEffect, useState } from "react";
export function Count({ start }: { start: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { setN(start); }, []);
  return <p>{n}</p>;
}
