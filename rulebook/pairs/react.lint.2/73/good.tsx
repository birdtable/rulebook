import { useRef } from "react";
export function Field() {
  const inputRef = useRef<HTMLInputElement>(null);
  return <input ref={inputRef} />;
}
