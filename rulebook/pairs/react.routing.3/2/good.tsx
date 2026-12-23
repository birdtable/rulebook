import { createFileRoute } from "@tanstack/react-router";

import { OrdersPage, ordersSearch } from "../orders";

export const Route = createFileRoute("/orders")({
  validateSearch: ordersSearch,
  component: Orders,
});

function Orders() {
  const { page } = Route.useSearch();
  return <OrdersPage page={page} />;
}
