new aws.iam.RolePolicyAttachment("orders", { role: role.name, policyArn });
new aws.iam.RolePolicyAttachmentsExclusive("orders", { roleName: role.name, policyArns: [policyArn] });
