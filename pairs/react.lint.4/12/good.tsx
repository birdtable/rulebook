import { useQuery } from "@tanstack/react-query";
export const useRows = () =>
  useQuery({
    queryKey: ["rows"],
    queryFn: async (): Promise<string[]> => [],
  });
