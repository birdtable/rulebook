import { visible } from "@app/access";

export function show(caller: Caller, user: User) {
  return visible(caller, "user", user);
}
