new aws.s3.Bucket("uploads");
new aws.sqs.Queue("work", { fifoQueue: true });
export const users = new aws.cognito.UserPool('users', {});
export const main = new sst.aws.Postgres('main', { vpc });
