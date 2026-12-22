new aws.s3.Bucket("uploads");
new aws.sqs.Queue("work", { fifoQueue: true });
