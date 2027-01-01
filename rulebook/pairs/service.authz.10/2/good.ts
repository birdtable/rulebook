export const pool = new aws.cognito.UserPool(
  "users",
  { schemas: [{ name: "tenant", attributeDataType: "String" }] },
  { ignoreChanges: ["schemas"] },
);
