import { useMemo } from 'react';
export const Count = ({ items }: { items: string[] }) => {
  const total = useMemo(() => items.length, [items]);
  return <p>{total}</p>;
};
