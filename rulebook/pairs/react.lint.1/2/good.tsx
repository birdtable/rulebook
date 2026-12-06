import { useEffect } from "react";
export function Tick({ id }: { id: string }) {
  useEffect(() => { document.title = id; }, [id]);
  return null;
}
