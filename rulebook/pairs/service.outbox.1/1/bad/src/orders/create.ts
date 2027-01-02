import { EventBridgeClient } from "@aws-sdk/client-eventbridge";
new EventBridgeClient({}).send(event);
