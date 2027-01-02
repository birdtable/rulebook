# A stand-in for the reader in front of a provider with an older number.
if [ "$1" = setup ]; then drawn=3 line=false; else drawn=0 line=true; fi
printf '{"at":"%s","mine":2,"theirs":1,"drawn":%s,"names":"provider","deploy_line":%s}\n' "$1" "$drawn" "$line"
