// A journey passes only as written: a skipped, expected-to-fail or retried test
// fails the run, and so does one that ran without journey.mjs's console guard.
export default class NoSkip {
  faults = [];
  onTestEnd(test, result) {
    const title = test.titlePath().filter(Boolean).join(" > ");
    if (result.status === "skipped") {
      this.faults.push(`skipped: ${title}`);
      return;
    }
    if (test.expectedStatus !== "passed") {
      this.faults.push(`expected to fail: ${title}`);
    }
    if (test.retries > 0) {
      this.faults.push(`may be retried: ${title}`);
    }
    if (!result.annotations.some((note) => note.type === "guarded")) {
      this.faults.push(`no console guard: ${title}`);
    }
  }
  onEnd() {
    if (this.faults.length === 0) {
      return undefined;
    }
    for (const fault of this.faults) {
      console.log(fault);
    }
    return { status: "failed" };
  }
}
