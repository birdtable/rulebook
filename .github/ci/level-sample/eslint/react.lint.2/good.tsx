import type { ReactElement } from "react";

export function List({ items }: { items: string[] }): ReactElement {
  return <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>;
}
