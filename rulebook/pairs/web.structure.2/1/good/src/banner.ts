import { put } from "./markup";

export function show(el: HTMLElement, html: string): void {
	put(el, html);
}
