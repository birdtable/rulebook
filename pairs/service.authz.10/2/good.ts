export const pool = new aws.cognito.UserPool(
  "users",
  { schemas: [{ name: "tenant", attributeDataType: "String" }] },
  { ignoreChanges: ["schemas"] },
);
export const members = new aws.cognito.UserPool("members", { name: "members" }, { ignoreChanges });
