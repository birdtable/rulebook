import { expect, test } from "@playwright/test";
import { readReport } from "./report";

test.describe("reading a report", () => {
  test("a caller with no role reads no report", async () => {
    const res = await readReport({ role: undefined });
    expect(res.status).toBe(403);
    const { code } = await res.json();
    expect(code).toBe("no_role");
  });

  test("a guest reads no report", async () => {
    const res = await readReport({ role: "guest" });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "no_role" });
  });
});
