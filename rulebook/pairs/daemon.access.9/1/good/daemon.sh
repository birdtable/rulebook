# A stand-in for the daemon started one way and asked what it opened.
case $1 in
missing) echo '{"listeners":0,"believed":0,"doctor_names":true}' ;;
unknown) echo '{"listeners":0,"believed":0,"doctor_names":true}' ;;
set) echo '{"listeners":1,"believed":1,"doctor_names":false}' ;;
esac
