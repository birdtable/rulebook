export const signedIn = (user: User) => ({ type: "user.signedIn", userId: user.id });

export const bySubject = (subjectEmail: string) => users.findOne({ subjectEmail });
