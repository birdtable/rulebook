export const a = { actor: body.actor };
export const b = { createdBy: req.body.userId };
export const c = { updatedBy: "system" };
export const d = (c) => c.req.body.actor;
export const e = (ctx) => ({ createdBy: ctx.body.who });
export const f = <Order />;
