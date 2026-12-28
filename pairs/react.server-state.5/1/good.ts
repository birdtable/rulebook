import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

export function usePingOnFocus(): void {
  useEffect(() => {
    const ping = () => void fetch("/ping");
    window.addEventListener("focus", () => void fetch("/seen"));
    window.addEventListener("blur", ping);
    return () => window.removeEventListener("blur", ping);
  }, []);
}

export function useLedger(): string {
  const { data } = useQuery({
    queryKey: ["ledger"],
    queryFn: async () => (await fetch("/ledger")).text(),
  });
  return data ?? "";
}
