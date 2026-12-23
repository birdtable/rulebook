export const client = new aws.cognito.UserPoolClient("web", {
  userPoolId: pool.id,
});
