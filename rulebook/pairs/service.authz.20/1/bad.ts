const NAME = "__Host-session=";

export function sessionId(cookieHeader: string): string | undefined {
	const found = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(NAME));
	return found?.slice(NAME.length);
}
