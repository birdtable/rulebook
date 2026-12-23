export const a = { actor: identity.subject };
export const c = { actor: "system", subject: "nightly-rollup" };
export const b = { createdBy: "svc:nightly-rollup" };
const body = await response.json();
expect(body.createdBy).toBe(identity.subject);
body.createdBy = identity.subject;
