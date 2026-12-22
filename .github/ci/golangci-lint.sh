# shellcheck shell=bash
# golangci_lint <dir>: golangci-lint from its release, checked against the sha256 tools.yaml pins, unpacked
# into <dir>. Sets lint_version. Sourced by pairs-tools.sh and prove-golangci-lint.sh.
golangci_lint() {
  local dir=$1 line sha name
  line=$(sed -n -E 's#^golangci-lint: \{version: ([0-9]+\.[0-9]+\.[0-9]+), linux_amd64: "sha256:([0-9a-f]{64})"\}$#\1 \2#p' tools.yaml)
  read -r lint_version sha <<<"$line" || true
  if [ -z "$sha" ]; then
    echo "::error file=tools.yaml::no golangci-lint line of the shape the job reads"; return 1
  fi
  name=golangci-lint-$lint_version-linux-amd64
  curl --fail --silent --show-error --location --output "$dir/$name.tar.gz" \
    "https://github.com/golangci/golangci-lint/releases/download/v$lint_version/$name.tar.gz"
  echo "$sha  $dir/$name.tar.gz" | sha256sum --check --quiet
  tar -xzf "$dir/$name.tar.gz" -C "$dir" --strip-components=1 "$name/golangci-lint"
}
