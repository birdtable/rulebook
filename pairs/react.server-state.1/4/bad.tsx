import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
export function M() {
  const m = useMutation({ mutationFn: async (n: number) => n });
  const go = useCallback(() => { m.mutate(1); }, [m]);
  return <button onClick={go}>go</button>;
}
