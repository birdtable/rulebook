export const pages = (client: Db) => paginateScan({ client }, { TableName: "orders" });
