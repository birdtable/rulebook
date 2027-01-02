import net from "node:net";

export function up(host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port: 22 });
    socket.once("connect", () => resolve(true));
    socket.once("error", () => resolve(false));
  });
}
