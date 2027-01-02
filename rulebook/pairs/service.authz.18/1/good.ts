import type { Response } from "express";

export function setSession(res: Response, id: string): void {
	res.cookie("__Host-session", id, { secure: true, httpOnly: true, path: "/", sameSite: "lax" });
}
