export function EditProfile({ dirty }: Props) {
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  return (
    <>
      <ProfileForm />
      {blocker.status === "blocked" && <DiscardDialog blocker={blocker} />}
    </>
  );
}
