export const Route = createFileRoute("/orders")({
  loader: () => fetch("/api/orders").then((r) => r.json()),
});
