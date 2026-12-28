export default defineConfig({ security: { csp: { directives: ["script-src 'self' 'unsafe-inline'"] } } });
