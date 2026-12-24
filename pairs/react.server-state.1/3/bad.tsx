import { useQuery } from "@tanstack/react-query";
export function U() {
  const { data, ...rest } = useQuery({ queryKey: ["u"], queryFn: () => 1 });
  return <p>{data}{String(rest.isPending)}</p>;
}
