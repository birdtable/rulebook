export const items = (): string[] => (navigator.platform.includes("Mac") ? ["tray", "open"] : ["open"]);
