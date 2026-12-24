package ledger

var s = &http.Server{Addr: a, ReadHeaderTimeout: t, ReadTimeout: t, IdleTimeout: t}
var c = &http.Client{Timeout: t}
