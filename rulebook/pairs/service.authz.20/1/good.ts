const NAME = "__Host-session=";

export class RepeatedSessionCookie extends Error {}

export function sessionId(cookieHeader: string): string | undefined {
	const found = cookieHeader.split(";").map((part) => part.trim()).filter((part) => part.startsWith(NAME));
	if (found.length > 1) throw new RepeatedSessionCookie("the request carries the session cookie twice");
	return found[0]?.slice(NAME.length);
}
