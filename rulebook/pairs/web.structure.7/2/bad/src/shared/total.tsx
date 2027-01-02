import { useQuery } from "@tanstack/react-query";
import { totalQuery } from "../modules/orders";

export const Total = () => <output>{useQuery(totalQuery).data}</output>;
