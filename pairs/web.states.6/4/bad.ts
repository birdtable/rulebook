export type User = { name: string };

export async function loadUser(url: string): Promise<User> {
  const response = await fetch(url);
  return (await response.json()) as User;
}
