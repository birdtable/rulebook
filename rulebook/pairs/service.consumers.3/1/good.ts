export const jobs = new sst.aws.Queue("Jobs", { dlq: dead.arn });
