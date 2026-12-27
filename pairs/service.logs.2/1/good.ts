export function create(logger: Logger, req: Request) {
  logger.info({ orderId: req.body.orderId }, "order received");
}

export function made(logger: Logger, req: Request) {
  logger.info(pick(req.body, ["orderId"]), "order made");
  logger.info("made", { id: idOf(req.body) });
}

export function seen(logger: Logger, req: Request) {
  logger.info("received", { empty: req.body === undefined, kind: typeof req.body });
  logger.info({ orderId: req.body["order-id"] });
  logger.info({ id: new Order(req.body).id });
}
