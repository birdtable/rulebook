package health

type Doc struct {
	Ready bool `json:"ready"`
	Version string `json:"version"`
	Commit string `json:"commit"`
	StartedAt string `json:"started_at"`
}
