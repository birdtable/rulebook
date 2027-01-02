export const a = { actor: identity.subject };
export const c = { updatedBy: identity.subject };
const body = await response.json();
expect(body.createdBy).toBe(identity.subject);
body.createdBy = identity.subject;
export const f = <Order />;
