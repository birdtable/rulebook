// The Vitest preset: what every project's runner does the same way. A project
// adds its own tests and projects with mergeConfig and changes none of these.
export default {
  test: {
    // A test imports what it uses.
    globals: false,
    // A run that finds no test is red.
    passWithNoTests: false,
    // The counts the coverage floor reads; on the slowest tier a run turns them on.
    coverage: { provider: "v8", reporter: ["text", "json-summary"] },
  },
};
