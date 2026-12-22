import { useMemo } from "react";
export const Total = ({ items }: { items: number[] }) => {
  const count = useMemo(async () => items.length, [items]);
  return <p>{String(count)}</p>;
};
