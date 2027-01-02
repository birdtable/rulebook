import { useId } from "react";
export function Field() {
  const label = useId();
  return <input id={label} />;
}
