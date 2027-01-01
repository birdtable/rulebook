const SHARED = "SEC-2: the one reason two entries share (#14).";

export const exemptions = [
  { rule: "SEC-2", repo: "shared", reason: SHARED },
  { rule: "NET-1", repo: "client", reason: "NET-1: the client signs here." },
  { rule: "NET-2", repo: "client", reason: "net.clients.2: the client retries here." },
  { rule: "NET-3", repo: "client", reason: "Agreed in https://example.com/team/client/issues/12." },
];
