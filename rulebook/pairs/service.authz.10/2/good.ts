export const pool = new aws.cognito.UserPool(
  "users",
  { schemas: [{ name: "tenant", attributeDataType: "String" }] },
  { ignoreChanges: ["schemas"] },
);
export const staff = new aws.cognito.UserPool("staff", { name: "staff" }, { ignoreChanges });
