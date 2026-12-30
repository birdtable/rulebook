export function EditProfile({ dirty }: Props) {
  const blocker = useBlocker(dirty);
  useBeforeUnload((e) => dirty && e.preventDefault());
  return (
    <>
      <ProfileForm />
      {blocker.state === "blocked" && <DiscardDialog blocker={blocker} />}
    </>
  );
}
