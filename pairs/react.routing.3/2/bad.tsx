import { createFileRoute } from "@tanstack/react-router";

import { OrdersPage } from "../orders.js";

export const Route = createFileRoute("/orders")({
  component: Orders,
});

function Orders() {
  const { page } = Route.useSearch();
  return <OrdersPage page={page} />;
}
