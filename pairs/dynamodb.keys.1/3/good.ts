export const key = (tenant: string, id: string) => ({ pk: userKey(tenant), sk: itemKey(id) });
