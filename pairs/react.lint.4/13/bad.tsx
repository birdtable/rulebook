import { useMemo } from 'react';
export const Page = ({ id }: { id: string }) => {
  useMemo(() => {
    track(id);
  }, [id]);
  return <p>{id}</p>;
};
