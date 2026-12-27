export function RequireUser({ user }: Props) {
  return user ? <Outlet /> : <Navigate to="/sign-in" />;
}
