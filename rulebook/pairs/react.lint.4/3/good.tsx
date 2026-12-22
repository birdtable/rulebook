export const List = ({ items }: { items: string[] }) => {
  const all = [...items, "last"];
  return <p>{all.length}</p>;
};
