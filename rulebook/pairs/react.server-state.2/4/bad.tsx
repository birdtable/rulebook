import { useQuery } from "@tanstack/react-query";

export function useUsers() {
  return useQuery({ queryKey: userKeys.all, queryFn: listUsers, staleTime: 30_000 });
}
