import { knownMessageKeys } from "../src/known-message-keys/index.ts";
import { tester } from "./tester.ts";

const options = [{ keys: ["basket.title"] }];
const unknown = [{ messageId: "unknown", data: { name: "basket.gone" } }];

tester.run("known-message-keys", knownMessageKeys, {
  valid: [
    { code: `t("basket.title");`, options },
    { code: 'other("basket.gone"); t(key); t(`basket.${part}`);', options },
  ],
  invalid: [
    { code: `t("basket.gone");`, options, errors: unknown },
    { code: `t("basket.gone");`, errors: unknown },
  ],
});
