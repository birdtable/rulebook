declare const body: string;
interface User {
  name: string;
}
export const user = JSON.parse(body) as User;
