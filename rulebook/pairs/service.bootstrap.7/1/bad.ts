export const a = publicEntry({ originCheck: process.env.ORIGIN_CHECK });
export const b = publicEntry({ originCheck: config.originCheck });
export const c = publicEntry({ originCheck });
