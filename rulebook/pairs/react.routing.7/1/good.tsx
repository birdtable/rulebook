export function requireUser({ user }: Context, at: ParsedLocation) {
  if (!user) throw redirect({ to: "/sign-in", search: { redirect: at.href } });
}

export const afterSignIn = (router: Router, redirect = "/") =>
  router.history.push(redirect);
