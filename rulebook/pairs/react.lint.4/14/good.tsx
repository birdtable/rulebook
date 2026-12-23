import { useMemo } from "react";
export const Matches = ({ data, filter }: { data: string[]; filter: (item: string) => boolean }) => {
  const filtered = useMemo(() => data.filter(filter), [data, filter]);
  return <p>{filtered.length}</p>;
};
