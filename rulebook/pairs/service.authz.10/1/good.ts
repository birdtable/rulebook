export const client = new aws.cognito.UserPoolClient("web", {
  userPoolId: pool.id,
  explicitAuthFlows: ["ALLOW_USER_SRP_AUTH"],
});
export const mobile = new aws.cognito.UserPoolClient("mobile", { userPoolId: pool.id, explicitAuthFlows });
