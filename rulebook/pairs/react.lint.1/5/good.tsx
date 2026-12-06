import { useQuery } from "@tanstack/react-query";
export function U({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["u", id], queryFn: () => fetch(`/u/${id}`) });
  return <p>{String(q.isPending)}</p>;
}
