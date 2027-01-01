export const send = (detail: string) => ({ busName: busName(stage), Detail: detail });
export const emit = (detail: string) => ({ "EventBusName": busName(stage), Detail: detail });

export const b = { EVENT_BUS_NAME: busName(stage) };

export const d = { EVENT_BUS_NAME: process.env.EVENT_BUS_NAME ?? "" };
