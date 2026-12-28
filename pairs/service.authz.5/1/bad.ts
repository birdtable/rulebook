export function show(caller: Caller, user: User) {
  if (caller.role !== "admin") delete user.salary;
  return user;
}
