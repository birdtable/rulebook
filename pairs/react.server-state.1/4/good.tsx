import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
export function M() {
  const { mutate } = useMutation({ mutationFn: async (n: number) => n });
  const go = useCallback(() => { mutate(1); }, [mutate]);
  return <button onClick={go}>go</button>;
}
