export const grant = { actions: ["execute-api:Invoke"], resources: [`${apiArn}/prod/GET/orders`] };
export const wide = { actions: ["execute-api:Invoke"], resources: ["arn:aws:execute-api:eu-west-1:123456789012:a1b2c3/prod/GET/orders"] };
