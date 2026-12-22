export const auditRow = (user: User, action: string) => ({ actorName: user.name, actorEmail: user.email, action });
