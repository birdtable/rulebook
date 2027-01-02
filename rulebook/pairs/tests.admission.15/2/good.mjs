import assert from "node:assert/strict";
import { test } from "node:test";
import { readReport } from "./report.mjs";

test("an expired session reads no report", async () => {
  const res = await readReport({ session: "expired" });
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.code, "session_expired");
});
