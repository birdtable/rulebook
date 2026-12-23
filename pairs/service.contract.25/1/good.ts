// The declared outer shape is { data }.
export const getOrder = async (id: string) => Response.json({ data: await order(id) });
