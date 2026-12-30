import { registeredEvents } from "../src/registered-events/index.ts";
import { tester } from "./tester.ts";

const options = [{ events: ["order.done"] }];
const unknown = [{ messageId: "unknown", data: { name: "order.settled" } }];

tester.run("registered-events", registeredEvents, {
  valid: [
    { code: `outbox.write(tx, "order.done", row);`, options },
    { code: `outbox.write(tx, name, row); inbox.write(tx, "x", row);`, options },
  ],
  invalid: [
    { code: `outbox.write(tx, "order.done", row);`, options: [{ events: ["order.done"], argument: 5 }], errors: [{ messageId: "unread", data: { argument: "5" } }] },
    { code: `outbox.write(tx, "order.settled", row);`, options, errors: unknown },
    { code: `outbox.write(tx, "order.settled", row);`, errors: unknown },
  ],
});
