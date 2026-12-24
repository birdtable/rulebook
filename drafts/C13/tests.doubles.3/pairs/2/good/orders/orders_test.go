package orders_test

import (
	"example.test/app/orders"
	"example.test/app/storetest"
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

func TestCharge(t *testing.T) {
	s := storetest.Open(t)
	p := &fakePayments{}
	charge(t, s, p)
	if p.chargeCalls != 1 {
		t.Fatal(p.chargeCalls)
	}
}

func charge(t *testing.T, s orders.Store, p orders.Payments) {
	t.Log(s.List())
	if err := p.Charge(1); err != nil {
		t.Fatal(err)
	}
}
