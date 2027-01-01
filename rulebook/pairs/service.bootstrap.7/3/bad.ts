const mode = process.env.ORIGIN_VERIFY_MODE;

export const handler = createService({ originCheck: pick(mode) });
