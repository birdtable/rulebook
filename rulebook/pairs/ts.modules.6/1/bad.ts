// The path is built at run time, so no tool can tell which module loads.
export const loadPage = (name: string) => import(`./pages/${name}`);
