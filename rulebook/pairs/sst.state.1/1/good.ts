new aws.route53.Zone("main", { name: "example.com" }, { import: zoneId, retainOnDelete: true });
new aws.route53.Zone("fresh", { name: "example.org" });
