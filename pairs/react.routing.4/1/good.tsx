export const Route = createRootRoute({ component: () => <Shell /> });
const height = typeof window !== "undefined" ? window.innerHeight : 0;
const theme = typeof localStorage !== "undefined" ? localStorage.getItem("theme") : null;
