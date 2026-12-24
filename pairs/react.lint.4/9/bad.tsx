import { useEffect, useState } from "react";
export const Count = () => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(1);
  }, []);
  return <p>{count}</p>;
};
