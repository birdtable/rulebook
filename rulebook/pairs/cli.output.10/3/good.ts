import { formatQuantity, type Quantity } from "../units/format";

export function powerText(watts: Quantity): string {
  return formatQuantity(watts);
}
