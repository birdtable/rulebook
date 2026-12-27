package ledger

import "net/http"

func forward(out *http.Request, priceToken string) {
	out.Header.Set("Authorization", "Bearer "+priceToken)
}
