import axios from "axios";

export async function up(url: string): Promise<boolean> {
  const res = await axios.post(url);
  return res.status === 200;
}
