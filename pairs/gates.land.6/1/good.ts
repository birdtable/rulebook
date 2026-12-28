export async function land(pr: Pr, conditions: Condition[]) {
  for (const c of conditions) {
    const why = await c.check(pr);
    if (why) fail(c.name, why);
  }
}
