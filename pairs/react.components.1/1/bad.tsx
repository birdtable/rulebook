import { useQuery } from "@tanstack/react-query";

export const Orders = () => <List rows={useQuery(ordersQuery).data} />;
