// Access patterns of the orders table:
// orderById: one order by its id, from the table key
export const orderById = (id: string) => ({ pk: `ORDER#${id}` });
export const ordersByCustomer = (id: string) => ({ gsi1pk: `CUSTOMER#${id}` });
