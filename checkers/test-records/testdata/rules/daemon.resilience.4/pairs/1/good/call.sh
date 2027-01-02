# A stand-in for a route called with a key and a request.
if [ -f "seen/$1" ]; then
  cmp -s "seen/$1" "$2" || exit 3
  echo added
  exit 0
fi
mkdir -p seen
cp "$2" "seen/$1"
cat "$2" >>orders.log
echo added
