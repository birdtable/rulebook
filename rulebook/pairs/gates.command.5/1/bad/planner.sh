# A stand-in for the project's planner asked about one planted condition.
if [ "$1" = unplaced ]; then echo '{"full":false,"why":""}'; exit 0; fi
printf '{"full":true,"why":"%s"}\n' "$1"
