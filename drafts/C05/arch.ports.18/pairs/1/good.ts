export const items = (capabilities: ReadonlySet<string>): string[] => (capabilities.has("tray") ? ["tray", "open"] : ["open"]);
