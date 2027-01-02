export const eventBusName = `${stage}-orders`;

export const EVENT_BUS_NAME = busName(stage);

export const busName = process.env.EVENT_BUS_NAME ?? "";
