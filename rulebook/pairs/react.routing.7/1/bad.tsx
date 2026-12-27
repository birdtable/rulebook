export function requireUser({ user }: Context) {
  if (!user) throw redirect({ to: "/sign-in" });
}

export const afterSignIn = (router: Router) => router.history.push("/");
