export const send = (detail: string) => ({ EventBusName: busName(stage), Detail: detail });

export const a = { eventBusName: `${stage}-events` };
