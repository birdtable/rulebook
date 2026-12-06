import { useState } from "react";
export function Name({ first, last }: { first: string; last: string }) {
  const full = `${first} ${last}`;
  const [open] = useState(false);
  return <p>{full}{open ? "!" : ""}</p>;
}
