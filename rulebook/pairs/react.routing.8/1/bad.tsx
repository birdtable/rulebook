export function EditProfile({ dirty }: Props) {
  useBeforeUnload((e) => dirty && e.preventDefault());
  return <ProfileForm />;
}
