import net from "node:net";

export function up(socketPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ path: socketPath });
    socket.once("connect", () => resolve(true));
    socket.once("error", () => resolve(false));
  });
}
