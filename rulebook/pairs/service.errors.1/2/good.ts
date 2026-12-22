export function load(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    report(error);
    return null;
  }
}
try { a(); } catch (e) { logger.error(e); throw e; }
try { a(); } catch (e) { logger.error(e); return; }
