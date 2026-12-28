package consumers

func read(dec *json.Decoder, e *OrderPlaced) error {
	return dec.Decode(e)
}
