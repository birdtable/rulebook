package orders_test

import (
	"example.test/app/orders"
	"testing"
)

type fakePayments struct{ statusCalls, chargeCalls int }

func (p *fakePayments) Status(string) string {
	p.statusCalls++
	return "paid"
}

func (p *fakePayments) Charge(int) error {
	p.chargeCalls++
	return nil
}

func TestStatus(t *testing.T) {
	p := &fakePayments{}
	showStatus(t, p)
	if p.statusCalls != 1 {
		t.Fatal(p.statusCalls)
	}
}

func showStatus(t *testing.T, p orders.Payments) { t.Log(p.Status("a")) }
