export const entry = { EventBusName: `orders-${stage}`, Source: "orders" };
export const other = { EventBusName: busFor(stage) };
