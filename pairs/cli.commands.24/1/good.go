package record

type Backup struct {
	Version int
	At      time.Time
	Result  string
	Detail  json.RawMessage
}
