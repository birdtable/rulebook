export async function load(id: string) {
  try {
    return await read(id);
  } catch (error) {
    log.error(error);
    throw error;
  }
}

export async function drop(id: string) {
  try {
    await remove(id);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
