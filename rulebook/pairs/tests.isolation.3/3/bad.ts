import { execFileSync } from "node:child_process";

execFileSync("docker", ["run", "--detach", "postgres:17"]);
