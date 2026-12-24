import { createFileRoute } from "@tanstack/react-router";

import { AboutPage, OrdersPage, loadOrders, ordersSearch } from "../orders.js";

export const Route = createFileRoute("/orders")({
  validateSearch: ordersSearch,
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ deps }) => loadOrders(deps.page),
  component: OrdersPage,
});

// a route that reads no search needs no schema
export const About = createFileRoute("/about")({
  component: AboutPage,
});
