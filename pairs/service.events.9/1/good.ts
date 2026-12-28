export const auditRow = (user: User, action: string) => ({ actorId: user.id, action });
