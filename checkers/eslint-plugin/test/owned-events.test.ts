import { ownedEvents } from "../src/owned-events/index.ts";
import { tester } from "./tester.ts";

const options = [{ families: ["shop.order"] }];
const unknown = [{ messageId: "unknown", data: { name: "shop.orders.made.v1" } }];

tester.run("owned-events", ownedEvents, {
  valid: [
    { code: `bus.publish("shop.order.made.v1", data);`, options },
    { code: `other.publish("x.y"); bus.publish(name, data);`, options },
  ],
  invalid: [
    { code: `this.bus.publish("shop.orders.made.v1", data);`, options: [{ families: ["shop.order"], calls: ["this.bus.publish"] }], errors: unknown },
    { code: `bus.publish("shop.orders.made.v1", data);`, options, errors: unknown },
    { code: `bus.publish("shop.orders.made.v1", data);`, errors: unknown },
  ],
});
