export const row = async (email: string) => {
  const user = await users.findOne({ email });
  return { actorId: user.id };
};
