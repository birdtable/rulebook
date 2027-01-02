import { useId } from "react";
export function Field() {
  const labelId = useId();
  return <input id={labelId} />;
}
