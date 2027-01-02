import { useRef } from "react";
export function Field() {
  const input = useRef<HTMLInputElement>(null);
  return <input ref={input} />;
}
