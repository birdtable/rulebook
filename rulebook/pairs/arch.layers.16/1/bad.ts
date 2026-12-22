export default [
  { from: "src/basket", disallow: ["src/checkout"] },
  { from: "src/catalog", disallow: ["src/basket"] },
];
