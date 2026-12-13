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
