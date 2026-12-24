export function load(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    // Nothing to do.
  }
}
