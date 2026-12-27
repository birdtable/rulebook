export const record = (event: SignIn) => insertOnce(auditTable, event);
