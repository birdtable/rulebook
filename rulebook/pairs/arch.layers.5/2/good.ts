import { total } from "@orders/ledger";
import { line } from "../../../orders/index.js";
import seed from "../../../orders/seed.json";
export const sum = total + line + seed.length;
