import type { ReactElement } from "react";
import { useEffect, useState } from "react";

export const Count = (): ReactElement => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(1);
  }, []);
  return <p>{count}</p>;
};
