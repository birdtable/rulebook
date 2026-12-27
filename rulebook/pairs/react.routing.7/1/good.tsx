export function RequireUser({ user }: Props) {
  const at = useLocation();
  return user ? <Outlet /> : <Navigate to="/sign-in" state={{ from: at }} />;
}
