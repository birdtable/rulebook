new Schedule("nightly", { every: "1 day", handler });
const rule = new aws.cloudwatch.EventRule("key-changes", {
  eventPattern: JSON.stringify({ source: ["aws.kms"], "detail-type": ["AWS API Call via CloudTrail"] }),
});
new aws.cloudwatch.EventTarget("key-changes-alarm", { rule: rule.name, arn: alarmTopic.arn });
