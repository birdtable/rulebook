new PolicyStatement({
  actions: ["events:PutEvents"],
  resources: [sharedBus.eventBusArn],
});
