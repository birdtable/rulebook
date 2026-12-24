# The version tools.yaml pins for a tool: its top-level `<tool>: <x.y.z>` line, read by that exact shape, and
# none or more than one ends the job. Sourced by checkers-go.sh and checkers-node.sh.
pin() {
  local n
  n=$(grep -c -E -- "^$1: [0-9]+\.[0-9]+\.[0-9]+\$" tools.yaml) || true
  if [ "$n" != 1 ]; then
    echo "::error file=tools.yaml::$1: $n lines of the shape the job reads, not one"; exit 1
  fi
  sed -n -E "s#^$1: ([0-9]+\.[0-9]+\.[0-9]+)\$#\1#p" tools.yaml
}

# pinned_node <folder>: leaves the Node tools.yaml pins first on PATH. Where the installed one is another, the
# pinned release is downloaded into that folder and held to the sha256 tools.yaml gives.
pinned_node() {
  local want sum
  want=$(pin node)
  [ "$(node --version 2>/dev/null || true)" != "v$want" ] || return 0
  sum=$(sed -n -E 's#^node-linux-x64: "sha256:([0-9a-f]{64})"$#\1#p' tools.yaml)
  if [ -z "$sum" ]; then
    echo "::error file=tools.yaml::no checksum for Node $want in tools.yaml"; exit 1
  fi
  curl -fsSL --retry 3 -o "$1/node.tar.xz" "https://nodejs.org/dist/v$want/node-v$want-linux-x64.tar.xz"
  echo "$sum  $1/node.tar.xz" | sha256sum -c -
  mkdir "$1/node"
  tar -xJf "$1/node.tar.xz" -C "$1/node" --strip-components=1
  export PATH="$1/node/bin:$PATH"
}
