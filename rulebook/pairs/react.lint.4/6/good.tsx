import { useMemo } from "react";
export const Total = ({ items }: { items: number[] }) => {
  const count = useMemo(() => items.length, [items]);
  return <p>{count}</p>;
};
