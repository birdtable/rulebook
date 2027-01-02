export const grant = { actions: ["s3:GetObject"], resources: ["arn:aws:s3:::uploads/*"] };
export const cors = { allowOrigins: ["*"] };
export const tracing = { actions: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords'], resources: ['*'] };
