import type { ReactElement } from "react";
import { useEffect, useState } from "react";

export const Count = ({ open }: { open: boolean }): ReactElement => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (open) {
      setCount(1);
    }
  }, [open]);
  return <p>{count}</p>;
};
