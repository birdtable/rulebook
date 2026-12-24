import { createRouter } from "@tanstack/react-router";

import { routeTree } from "./route-tree.js";
import { ErrorView, NotFoundView } from "./views.js";

export const router = createRouter({
  routeTree,
  defaultErrorComponent: ErrorView,
  defaultNotFoundComponent: NotFoundView,
  scrollRestoration: true,
});
