import { useEffect } from 'react';
export const Page = ({ id }: { id: string }) => {
  useEffect(() => {
    track(id);
  }, [id]);
  return <p>{id}</p>;
};
