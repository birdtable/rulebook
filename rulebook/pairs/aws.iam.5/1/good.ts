export const client = { refreshTokenRotation: true, explicitAuthFlows: ["ALLOW_USER_SRP_AUTH"] };
export const refresh = new GetTokensFromRefreshTokenCommand({ ClientId, RefreshToken: token });
