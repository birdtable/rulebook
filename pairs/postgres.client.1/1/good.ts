import { findUser } from "../store/users";

export const handler = (id: string) => findUser(id);
