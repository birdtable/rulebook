export const Row = ({ item }: { item: { label: string } }) => {
  item.label = "last";
  return <p>{item.label}</p>;
};
