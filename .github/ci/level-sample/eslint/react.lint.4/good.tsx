import type { ReactElement } from "react";
import { useState } from "react";

export const Count = (): ReactElement => {
  const [count, setCount] = useState(0);
  return <button type="button" onClick={() => { setCount(1); }}>{count}</button>;
};
