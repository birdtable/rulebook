import { useEffect, useState } from "react";

export function useLedger(): string {
  const [total, setTotal] = useState("");
  useEffect(() => {
    void fetch("/ledger").then(async (answer) => setTotal(await answer.text()));
  }, []);
  return total;
}
