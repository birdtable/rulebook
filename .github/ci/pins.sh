# The mirrors of tools.yaml's go and node lines: go-analyzers' go.mod (read by content's go-version-file) and
# .node-version (node-version-file) each name the version tools.yaml pins, and a line that differs ends the job.
# Sourced by checkers.sh and checkers-node.sh.
pin() {
  local n
  n=$(grep -c -E -- "^$1: [0-9]+\.[0-9]+\.[0-9]+\$" tools.yaml) || true
  if [ "$n" != 1 ]; then
    echo "::error file=tools.yaml::$1: $n lines of the shape the job reads, not one"; exit 1
  fi
  sed -n -E "s#^$1: ([0-9]+\.[0-9]+\.[0-9]+)\$#\1#p" tools.yaml
}
