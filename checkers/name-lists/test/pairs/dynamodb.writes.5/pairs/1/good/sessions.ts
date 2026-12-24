export function getSession(id: string) {
	return query(id, "expiresAt > :now");
}
