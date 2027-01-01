import { publish } from "../relay/bus.js";

export const created = (id: string) => publish("order.created", { id });
