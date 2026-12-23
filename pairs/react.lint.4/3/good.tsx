export const Row = ({ item }: { item: { label: string } }) => {
  const shown = { ...item, label: "last" };
  return <p>{shown.label}</p>;
};
