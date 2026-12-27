export const Route = createFileRoute("/orders")({
  loader: ({ context }) => context.queryClient.query({ ...ordersQuery, staleTime: "static" }),
});
export const Items = createFileRoute("/items")({
  loader: ({ context }) => context.queryClient.query({ queryKey: ["items"], queryFn: () => fetch("/items"), staleTime: "static" }),
});
