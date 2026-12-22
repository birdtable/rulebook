export const send = (detail: string) => ({ busName: busName(stage), Detail: detail });
export const emit = (detail: string) => ({ "EventBusName": busName(stage), Detail: detail });
