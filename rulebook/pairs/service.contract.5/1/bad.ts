export const createOrder = (event: { body: string }) => save(JSON.parse(event.body));
