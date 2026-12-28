import { OrdersPage } from "../orders";

export const Route = createFileRoute("/orders")({ component: OrdersPage });
export const Layout = createFileRoute("/_layout")({ component: () => <Outlet /> });
