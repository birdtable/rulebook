import { Signer } from "@aws-sdk/rds-signer";

export const password = (signer: Signer) => signer.getAuthToken();
