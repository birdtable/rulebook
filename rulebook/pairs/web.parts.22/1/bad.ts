import * as icons from "lucide-react";
import check from "lucide-react/dist/esm/icons/check";
export const icon = (name: keyof typeof icons) => icons[name] ?? check;
