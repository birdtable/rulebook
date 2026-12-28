package consumers

func read(dec *json.Decoder, e *OrderPlaced) error {
	dec.DisallowUnknownFields()
	return dec.Decode(e)
}
