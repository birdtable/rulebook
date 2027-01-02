import type { Response } from "express";

export function setSession(res: Response, id: string): void {
	res.cookie("session", id, { httpOnly: true, domain: "example.com" });
}
