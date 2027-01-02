import { useCallback } from "react";
import { useTick } from "./tick";
export function useList(item: string) {
  useTick();
  return useCallback(() => [item], [item]);
}
