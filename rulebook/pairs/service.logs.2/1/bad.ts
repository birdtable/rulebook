export function create(logger: Logger, req: Request) {
  logger.info({ body: req.body }, "order received");
}

export function answer(logger: Logger, res: Response) {
  logger.debug(JSON.stringify(res.body));
}

export function echo(logger: Logger, req: Request) {
  logger.info({ ...req.body });
  logger.info(`received ${req.body}`);
}
