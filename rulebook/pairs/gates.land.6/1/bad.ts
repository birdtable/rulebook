export async function land(pr: Pr) {
  if (!pr.reviewed) fail("review");
  if (pr.behind) fail("behind"); // each new condition is one more line here
}
