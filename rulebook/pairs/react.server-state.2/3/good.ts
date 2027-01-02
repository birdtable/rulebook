import { useQuery } from "@tanstack/react-query";

import { policy } from "./cache-policy.js";

export function useUsers() {
  return useQuery({ queryKey: userKeys.all, queryFn: listUsers, ...policy.users });
}
