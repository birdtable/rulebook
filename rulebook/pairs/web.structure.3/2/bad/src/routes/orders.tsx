import { useSuspenseQuery } from "@tanstack/react-query";
import { ordersQuery, OrdersPage } from "../modules/orders";

export const Page = () => <OrdersPage orders={useSuspenseQuery(ordersQuery).data} />;
