# A stand-in for the broker handing the consumer one message.
echo taken >>taken.log
if cmp -s seen "$1"; then exit 0; fi
cp "$1" seen
cat "$1" >>orders.log
