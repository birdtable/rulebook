import { findUser } from "../store/users.js";

export const handler = (id: string) => findUser(id);
