import { cachePolicy } from "../src/cache-policy/index.ts";
import { tester } from "./tester.ts";

const options = [{ policy: ["src/cache/policy.ts"], keys: ["src/cache/keys.ts"] }];
const filename = "src/views/basket.ts";
const time = (name: string) => ({ messageId: "time", data: { name } });
const key = { messageId: "key" };

tester.run("cache-policy", cachePolicy, {
  valid: [
    // An empty key names no namespace.
    { code: `useQuery({ queryKey: [] });`, filename, options },
    { code: `const q = { staleTime: 30_000, gcTime: Infinity };`, filename: "src/cache/policy.ts", options },
    { code: `const k = { queryKey: ["basket"] };`, filename: "src/cache/keys.ts", options },
    { code: `useQuery({ queryKey: [keys.basket, id], staleTime: policy.short });`, filename, options },
    { code: `useQuery({ queryKey: keys.basket(id) });`, filename, options },
  ],
  invalid: [
    { code: `useQuery({ staleTime: 30000 });`, filename, options, errors: [time("staleTime")] },
    { code: `useQuery({ gcTime: 5 * 60 * 1000 });`, filename, options, errors: [time("gcTime")] },
    { code: `useQuery({ "staleTime": Infinity });`, filename, options, errors: [time("staleTime")] },
    { code: `useQuery({ queryKey: ["basket", id] });`, filename, options, errors: [key] },
    { code: "useQuery({ queryKey: [`basket`] as const });", filename, options, errors: [key] },
    { code: `useQuery({ staleTime: 1 });`, filename: "src/cache/keys.ts", options, errors: [time("staleTime")] },
  ],
});
