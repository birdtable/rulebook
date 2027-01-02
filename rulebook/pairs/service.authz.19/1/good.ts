import { randomBytes } from "node:crypto";
import type { SessionStore } from "./store";

const IDLE_MS = 30 * 60 * 1000;
const TOTAL_MS = 12 * 60 * 60 * 1000;

export async function signIn(store: SessionStore, userId: string, before: string | undefined, now: number): Promise<string> {
	if (before !== undefined) await store.remove(before);
	const id = randomBytes(32).toString("base64url");
	await store.put(id, { userId, startedAt: now, usedAt: now });
	return id;
}

export async function read(store: SessionStore, id: string, now: number): Promise<string | undefined> {
	const session = await store.get(id);
	if (session === undefined) return undefined;
	if (now - session.usedAt > IDLE_MS || now - session.startedAt > TOTAL_MS) {
		await store.remove(id);
		return undefined;
	}
	await store.touch(id, now);
	return session.userId;
}

export async function signOut(store: SessionStore, id: string): Promise<void> {
	await store.remove(id);
}

export async function withdrawAccess(store: SessionStore, userId: string): Promise<void> {
	await store.removeAllOf(userId);
}
