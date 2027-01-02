export const role = new aws.iam.Role('fn', { assumeRolePolicy: trust, managedPolicyArns: [policy.arn] });
