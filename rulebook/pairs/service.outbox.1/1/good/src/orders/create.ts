import { bus } from "../outbox/publish";
bus.send(event);
