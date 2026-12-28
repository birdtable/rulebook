import type { Foo as Other } from "./index.js";
export interface Foo {
  name: string;
}
export type Bar = Other;
