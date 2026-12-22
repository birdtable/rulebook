export const List = ({ items }: { items: string[] }) => {
  items.push("last");
  return <p>{items.length}</p>;
};
