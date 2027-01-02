import { sign, verify } from "./token";

type Claims = { userId: string };

// The session is the signed cookie itself: nothing here can end it before its date.
export function signIn(userId: string): string {
	return sign({ userId }, { expiresIn: "30d" });
}

export function read(cookie: string): Claims {
	return verify(cookie);
}

export function signOut(): string {
	return "";
}
