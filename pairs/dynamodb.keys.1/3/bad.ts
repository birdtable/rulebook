export const key = (tenant: string, id: string) => ({ pk: `${tenant}#USER`, sk: "ITEM#" + id });
