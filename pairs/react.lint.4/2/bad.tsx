import { useRef } from "react";
export const Count = () => {
  const clicks = useRef(0);
  return <p>{clicks.current}</p>;
};
