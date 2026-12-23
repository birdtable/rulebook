export async function move(client: Client) {
  await client.query("BEGIN");
  await client.query(`start transaction isolation level serializable`);
}
