import { createRouter } from "@tanstack/react-router";

import { routeTree } from "./route-tree";
import { ErrorView, NotFoundView } from "./views";

export const router = createRouter({
  routeTree,
  defaultErrorComponent: ErrorView,
  defaultNotFoundComponent: NotFoundView,
  scrollRestoration: true,
});
