mailQueue.subscribe("src/mail.handler", { transform: { eventSourceMapping: { scalingConfig: { maximumConcurrency: MAIL_CONCURRENCY } } } });
