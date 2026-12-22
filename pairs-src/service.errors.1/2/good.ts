export function load(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    // The caller reports it.
    throw error;
  }
}
