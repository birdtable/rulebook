export const wipe = (items: object[]) => new TransactWriteItemsCommand({ TransactItems: items });
