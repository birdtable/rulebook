import { publish } from "../relay/bus.js";

export const created = (id) => publish("order.created", { id });
