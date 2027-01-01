import { bill } from "./invoices.js";
import { total } from "./totals.js";
export const order = () => bill() + total;
