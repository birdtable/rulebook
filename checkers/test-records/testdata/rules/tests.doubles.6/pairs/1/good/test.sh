test "$(cat answer.txt)" = 7 || exit 1
echo golden/total.txt >used.txt
echo '[{"type": "Result", "member": "ok", "sampled": true}]' >members.json
