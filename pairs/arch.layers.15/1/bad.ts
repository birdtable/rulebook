import { readFileSync } from "node:fs";

// A second copy of the layer check, kept in this site.
export function checkLayers(graph: string): string[] {
  return readFileSync(graph, "utf8").split("\n");
}
