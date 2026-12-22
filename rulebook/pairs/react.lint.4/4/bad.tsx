import { useState } from "react";
export const Count = () => {
  const [count, setCount] = useState(0);
  setCount(1);
  return <p>{count}</p>;
};
