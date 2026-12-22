new aws.s3.Bucket("uploads", {}, { retainOnDelete: true });
new aws.sqs.Queue("work", { fifoQueue: true }, { retainOnDelete: true });
new aws.sns.Topic("news");
