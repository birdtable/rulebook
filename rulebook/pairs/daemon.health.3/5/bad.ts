export async function up(url: string): Promise<boolean> {
  const res = await fetch(url, { method: "POST" });
  return res.ok;
}
