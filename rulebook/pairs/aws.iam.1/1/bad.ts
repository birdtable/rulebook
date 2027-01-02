export const grant = { actions: ["s3:*", "s3:Get*"], resources: "*" };
export const other = { action: `sqs:*` };
export const mixed = { actions: ['xray:PutTraceSegments', 'cloudwatch:PutMetricData'], resources: ['*'] };
