export const signedIn = (user: User) => ({ type: "user.signedIn", subjectEmail: user.email });
