package fixture_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

func TestPlan(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	res, err := srv.Client().Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	dir := t.TempDir()
	if _, err := os.ReadDir(dir); err != nil {
		t.Fatal(err)
	}
}
