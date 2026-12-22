import { useState } from "react";
export const Count = () => {
  const [count] = useState(1);
  return <p>{count}</p>;
};
