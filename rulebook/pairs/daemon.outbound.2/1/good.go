package notify

func send(c Channel, b *Budget, log Logger, m Message) Record {
	if !b.Take(c.Service) {
		return Record{To: c.Name, Error: "today's allowance is used"}
	}
	if err := post(c.URL, c.Token, m); err != nil {
		log.Error("send", "err", withoutSecrets(err, c))
		return Record{To: c.Name, Error: "the service refused the message"}
	}
	return Record{To: c.Name}
}
