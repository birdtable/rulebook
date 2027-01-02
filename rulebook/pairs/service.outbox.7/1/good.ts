export const send = (detail: string) => ({ EventBusName: busName(stage), Detail: detail });

export const a = { eventBusName: `${stage}-events` };

export const c = { eventBusName: process.env.EVENT_BUS_NAME ?? "" };
