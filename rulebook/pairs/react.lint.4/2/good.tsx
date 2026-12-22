import { useRef } from "react";
export const Count = () => {
  const clicks = useRef(0);
  return <button onClick={() => (clicks.current += 1)}>add</button>;
};
