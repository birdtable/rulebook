export const zone = new aws.route53.Zone("shared", { name: "example.com" }, { import: "Z0123456789", retainOnDelete: false } /* the shared zone */);
