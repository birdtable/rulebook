export const send = (detail: string) => ({ EventBusName: busName(stage), Detail: detail });
