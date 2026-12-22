// A skipped test is not a passed one: a run that skips any fails.
export default class NoSkip {
  skipped = [];
  onTestEnd(test, result) {
    if (result.status === "skipped") {
      this.skipped.push(test.titlePath().filter(Boolean).join(" > "));
    }
  }
  onEnd() {
    if (this.skipped.length === 0) {
      return undefined;
    }
    for (const title of this.skipped) {
      console.log(`skipped: ${title}`);
    }
    return { status: "failed" };
  }
}
