import { total } from "@orders/ledger";
import { line } from "../../../orders/index.js";
import seed from "../../../orders/seed.json";
import { engines } from "../../../test/engines.js";
export const sum = total + line + seed.length + engines.length;
