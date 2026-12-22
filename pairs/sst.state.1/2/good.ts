export const bucket = new aws.s3.BucketV2("Shared", {}, { import: "shared-bucket", retainOnDelete: true });
export const exportsMap = { ".": { import: "./index.js" } };
