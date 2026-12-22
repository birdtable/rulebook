import { useForm } from "react-hook-form";
export function F() {
  const { watch } = useForm<{ a: string }>();
  const a = watch("a");
  return <p>{a}</p>;
}
