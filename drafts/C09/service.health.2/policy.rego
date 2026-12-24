package rules

import rego.v1

wanted := {"Errors", "Throttles", "Duration"}

alarmed(function, metric) if {
	some alarm in input.Resources
	alarm.Type == "AWS::CloudWatch::Alarm"
	alarm.Properties.MetricName == metric
	some dimension in alarm.Properties.Dimensions
	dimension.Name == "FunctionName"
	dimension.Value.Ref == function
}

deny_service_health_2 contains msg if {
	some name, resource in input.Resources
	resource.Type == "AWS::Lambda::Function"
	some metric in wanted
	not alarmed(name, metric)
	msg := sprintf("service.health.2: function %s has no alarm on %s", [name, metric])
}
