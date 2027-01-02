import { execSync } from "node:child_process";

execSync("docker run --detach amazon/dynamodb-local:2.5.2");
