package rules

import rego.v1

resources := object.get(input, "Resources", {})

# The queues this template's functions consume.
consumed contains name if {
	some mapping in resources
	mapping.Type == "AWS::Lambda::EventSourceMapping"
	name := mapping.Properties.EventSourceArn["Fn::GetAtt"][0]
}

# The queues that are themselves a dead-letter queue: a function that reads one needs no second one.
dead_letters contains name if {
	some source in resources
	name := source.Properties.RedrivePolicy.deadLetterTargetArn["Fn::GetAtt"][0]
}

deny_service_consumers_3 contains msg if {
	some name in consumed
	not name in dead_letters
	queue := resources[name]
	queue.Type == "AWS::SQS::Queue"
	not queue.Properties.RedrivePolicy
	msg := sprintf("service.consumers.3: queue %s is consumed and has no RedrivePolicy to a dead-letter queue", [name])
}

deny_service_consumers_3 contains msg if {
	some name, subscription in resources
	subscription.Type == "AWS::SNS::Subscription"
	not subscription.Properties.RedrivePolicy
	msg := sprintf("service.consumers.3: subscription %s has no RedrivePolicy to a dead-letter queue", [name])
}
