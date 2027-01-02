export const read = new SharedFunction("read", { handler: "src/read.handler" });
export const logs = new ServiceLogGroup("read");
