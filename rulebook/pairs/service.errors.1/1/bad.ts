export async function load(id: string) {
  try {
    return await read(id);
  } catch {
    return [];
  }
}

export async function drop(id: string) {
  try {
    await remove(id);
  } catch {
    // ignore
  }
}
