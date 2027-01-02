import { oneNetworkModule } from "../src/one-network-module/index.ts";
import { tester } from "./tester.ts";

const options = [{ allow: ["src/gateway"] }];
const filename = "src/views/basket.ts";
const use = (name: string) => ({ messageId: "use", data: { name } });

tester.run("one-network-module", oneNetworkModule, {
  valid: [
    // Other names taken off a host, and a host held whole.
    { code: `const { fetch: load } = client;`, filename, options },
    { code: `const { ...rest } = window;`, filename, options },
    { code: `const { location } = window;`, filename, options },
    { code: `host = window;`, filename, options },
    { code: `const open = socket.readyState === WebSocket.OPEN;`, filename, options },
    { code: `if (x instanceof XMLHttpRequest) stop();`, filename, options },
    { code: `await fetch("/basket");`, filename: "src/gateway/client.ts", options },
    { code: `const fetch = load; fetch("/basket");`, filename, options },
    { code: `function f(window: Fake) { window.fetch("/basket"); }`, filename, options },
    { code: `let f: typeof fetch;`, filename, options },
    { code: `let s: WebSocket;`, filename, options },
    { code: `client.fetch("/basket");`, filename, options },
    { code: `const done = state === window.XMLHttpRequest.DONE;`, filename, options },
    { code: `const xhr = value instanceof XMLHttpRequest;`, filename, options },
    { code: `const has = typeof fetch === "function";`, filename, options },
    { code: `const has = typeof window.fetch === "function";`, filename, options },
    { code: `const view = <WebSocket />;`, filename: "src/views/basket.tsx", options },
  ],
  invalid: [
    { code: `({ fetch: get } = window);`, filename, options, errors: [use("fetch")] },
    { code: `fetch("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `fetch("/basket");`, filename: "src/gateway-old/client.ts", options, errors: [use("fetch")] },
    { code: `window.fetch("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `globalThis["fetch"]("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `const { fetch: get } = self; get("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `const get = fetch;`, filename, options, errors: [use("fetch")] },
    { code: `fetch.call(window, "/basket");`, filename, options, errors: [use("fetch")] },
    { code: `new WebSocket(url);`, filename, options, errors: [use("WebSocket")] },
    { code: `new EventSource(url);`, filename, options, errors: [use("EventSource")] },
    { code: `new window.XMLHttpRequest();`, filename, options, errors: [use("XMLHttpRequest")] },
    { code: `navigator.sendBeacon(url, body);`, filename, options, errors: [use("sendBeacon")] },
    { code: `window.navigator["sendBeacon"](url);`, filename, options, errors: [use("sendBeacon")] },
    { code: `fetch("/basket");`, filename, errors: [use("fetch")] },
    { code: `(fetch as Fetcher)("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `fetch!("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `const get = fetch satisfies Fetcher;`, filename, options, errors: [use("fetch")] },
    { code: `(window as any).fetch("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `(globalThis as any)["fetch"]("/basket");`, filename, options, errors: [use("fetch")] },
    { code: `const { fetch: get } = window as any;`, filename, options, errors: [use("fetch")] },
    { code: `(navigator as any).sendBeacon(url);`, filename, options, errors: [use("sendBeacon")] },
  ],
});
