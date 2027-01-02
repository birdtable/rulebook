import { useCallback } from "react";
import { useTick } from "./tick";
export function useList(item: string) {
  const list: string[] = [];
  useTick();
  list.push(item);
  return useCallback(() => list, [list]);
}
