package rules

import rego.v1

flags := {"BlockPublicAcls", "BlockPublicPolicy", "IgnorePublicAcls", "RestrictPublicBuckets"}

buckets[name] := object.get(resource, "Properties", {}) if {
	some name, resource in input.Resources
	resource.Type == "AWS::S3::Bucket"
}

deny_aws_resources_2 contains msg if {
	some name, properties in buckets
	some flag in flags
	object.get(object.get(properties, "PublicAccessBlockConfiguration", {}), flag, false) != true
	msg := sprintf("aws.resources.2: bucket %s does not set %s", [name, flag])
}

deny_aws_resources_2 contains msg if {
	some name, properties in buckets
	not properties.BucketEncryption
	msg := sprintf("aws.resources.2: bucket %s sets no BucketEncryption", [name])
}
