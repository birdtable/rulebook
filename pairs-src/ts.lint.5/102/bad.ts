export async function read(load: () => Promise<number>): Promise<number> {
  try {
    return load();
  } catch {
    return 0;
  }
}
