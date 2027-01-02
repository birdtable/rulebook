export const createOrder = (input: { body: NewOrder }) => save(input.body);
export const createOrderAtEdge = (event: { body: string }) => save(NewOrder.parse(JSON.parse(event.body)));
