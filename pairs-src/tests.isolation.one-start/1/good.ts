import { inject, test } from "vitest";
test("reads a row", () => read(inject("databaseUrl")));
