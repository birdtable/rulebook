let renders = 0;
export const Count = () => {
  renders += 1;
  return <p>{renders}</p>;
};
