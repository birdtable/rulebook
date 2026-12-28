import { QueryClient } from "@tanstack/react-query";
import { userFresh } from "./query-policy.js";

export const options = {
  queryKey: ["user"],
  staleTime: userFresh,
};

export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000 } },
});
