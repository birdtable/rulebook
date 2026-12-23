export const client = new aws.cognito.UserPoolClient("web", {
  userPoolId: pool.id,
  explicitAuthFlows: ["ALLOW_USER_SRP_AUTH"],
});
export const api = new aws.cognito.UserPoolClient("api", { userPoolId: pool.id, explicitAuthFlows });
