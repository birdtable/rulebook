import { createFileRoute } from "@tanstack/react-router";
import { OrdersPage } from "../orders";

export const Route = createFileRoute("/orders")({
  loader: () => fetch("/api/orders"),
  component: OrdersPage,
});
