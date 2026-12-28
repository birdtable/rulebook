package notify

func send(c Channel, m Message) Record {
	err := post(c.URL, c.Token, m)
	return Record{To: c.URL, Error: fmt.Sprint(err)}
}
