export const close = (order: Order) => writeVersioned({ ...order, closed: true });
