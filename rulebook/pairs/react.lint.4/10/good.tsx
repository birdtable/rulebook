import { useInfiniteQuery } from "@tanstack/react-query";
export const useRows = () =>
  useInfiniteQuery({
    queryKey: ["rows"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => load(pageParam),
    getNextPageParam: (last) => last.next,
  });
