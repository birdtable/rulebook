import { useQuery } from "@tanstack/react-query";
export function U() {
  const { data } = useQuery({ queryKey: ["u"], queryFn: () => 1 });
  return <p>{data}</p>;
}
