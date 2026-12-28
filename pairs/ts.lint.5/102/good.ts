export async function read(load: () => Promise<number>): Promise<number> {
  try {
    return await load();
  } catch {
    return 0;
  }
}
