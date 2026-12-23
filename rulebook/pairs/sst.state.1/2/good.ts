export const zone = new aws.route53.Zone("shared", { name: "example.com" }, { import: "Z0123456789", retainOnDelete: true } /* the shared zone */);
export const labels = { import: "Import", export: "Export" };
export const toolbar = new Toolbar("main", { import: "Import" });
