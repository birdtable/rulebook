import cors from "cors";

export function allow(res) {
  res.setHeader("Access-Control-Allow-Origin", "https://app.example.invalid");
  return [
    { "Access-Control-Allow-Origin": `https://app.example.invalid` },
    cors({ origin: "https://app.example.invalid" }),
    cors({ "origin": `https://app.example.invalid` }),
    cors({ origin: ["https://app.example.invalid"] }),
  ];
}
