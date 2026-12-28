// Access patterns of the orders table:
// orderById: one order by its id, from the table key
// ordersByCustomer: the orders of one customer, from the index gsi1
export const orderById = (id: string) => ({ pk: `ORDER#${id}` });
export const ordersByCustomer = (id: string) => ({ gsi1pk: `CUSTOMER#${id}` });
