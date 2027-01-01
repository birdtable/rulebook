export const row = (userId: string, sourceIp: string) => ({ userId, sourceIp });

export const row9 = async (email: string) => {
  const user = await users.findOne({ email });
  return { actorId: user.id };
};
