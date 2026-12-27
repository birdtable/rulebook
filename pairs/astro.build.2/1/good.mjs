import base from "./base.mjs";
export default defineConfig({ security: { csp: { directives: ["style-src 'self' 'unsafe-inline'"] } } });
export const other = defineConfig({ ...base });
export const third = defineConfig(base);
