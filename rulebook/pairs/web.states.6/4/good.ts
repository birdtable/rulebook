export type User = { name: string };

function isUser(value: unknown): value is User {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string";
}

export async function loadUser(url: string): Promise<User> {
  const response = await fetch(url);
  const body: unknown = await response.json();
  if (!isUser(body)) {
    throw new Error("the response is not a user");
  }
  return body;
}
