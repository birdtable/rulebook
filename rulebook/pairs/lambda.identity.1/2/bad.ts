export const inline = new aws.iam.RolePolicy('inline', { role: fnRole.id, policy });
