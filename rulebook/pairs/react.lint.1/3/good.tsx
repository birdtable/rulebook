import { useForm } from "react-hook-form";
export function F() {
  const { register } = useForm<{ a: string }>();
  return <input {...register("a")} />;
}
