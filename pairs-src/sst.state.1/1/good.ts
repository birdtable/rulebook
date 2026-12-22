export const role = new aws.iam.Role("deploy", args, { import: "deploy", retainOnDelete: true });
