import { createFileRoute } from "@tanstack/react-router";

import { OrdersPage, loadOrders } from "../orders.js";

export const Route = createFileRoute("/orders")({
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ deps }) => loadOrders(deps.page),
  component: OrdersPage,
});
