#!/usr/bin/env bash
# gragas validate, by a build of gragas's main, over this book, and nothing else. It shows early what a
# newer engine says to the book's present form. gragas check and the plugins are not judged here: the
# jobs that run the released gragas tools.yaml pins judge them, and this job replaces none of them.
# The build reads no settings but the git it is given, in a home of its own. Run from the repository's
# root by ci.yml.
set -euo pipefail

trap 'echo "validate only: gragas check and the plugins are not judged by this job"' EXIT

work=$(mktemp -d "${RUNNER_TEMP:?}/gragas-main.XXXXXX")
bash .github/ci/gragas-build.sh "$work/build"
mkdir "$work/home"
env -i HOME="$work/home" PATH=/usr/bin:/bin GRAGAS_GIT="$(command -v git)" "$work/build/gragas" validate
