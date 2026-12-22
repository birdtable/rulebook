export const send = (detail: string) => ({ busName: "orders-prod", Detail: detail });
export const emit = (detail: string) => ({ "EventBusName": "orders-prod", Detail: detail });
