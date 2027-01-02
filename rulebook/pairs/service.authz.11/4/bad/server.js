import cors from "cors";

export function allow(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  return [
    { "Access-Control-Allow-Origin": `*` },
    cors({ origin: "*" }),
    cors({ "origin": `*` }),
    cors({ origin: true }),
  ];
}
