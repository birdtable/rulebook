import { createFileRoute } from "@tanstack/react-router";
import { OrdersPage } from "../orders";

export const Route = createFileRoute("/orders")({ component: OrdersPage });
