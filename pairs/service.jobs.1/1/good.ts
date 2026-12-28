import { recordRun } from "@app/job-runs";

export async function cleanup(db: Db) {
  await recordRun(db, "cleanup", () => purge(db));
}
