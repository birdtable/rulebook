// The Astro config of a static site, written by hand. A project spreads it into its own config and
// adds what is its own, such as `site` and its integrations. It names no adapter: the site is a
// folder of files.
export default {
  output: "static",
  build: {
    assets: "assets",
    format: "directory",
    inlineStylesheets: "never",
  },
  security: {
    csp: true,
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
};
