import { createFileRoute } from "@tanstack/react-router";
import { loadOrders } from "../orders";

export const Route = createFileRoute("/orders")({
  loader: ({ context }) => context.http.fetch("/api/orders"),
});
