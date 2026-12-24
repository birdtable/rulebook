import { useInfiniteQuery } from "@tanstack/react-query";
export const useRows = () =>
  useInfiniteQuery({
    queryKey: ["rows"],
    initialPageParam: 0,
    getNextPageParam: (last) => last.next,
    queryFn: ({ pageParam }) => load(pageParam),
  });
