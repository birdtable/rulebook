import DOMPurify from "dompurify";

export function put(el: HTMLElement, html: string): void {
	el.innerHTML = DOMPurify.sanitize(html);
}
