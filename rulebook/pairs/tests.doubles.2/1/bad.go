package ledger

import (
	"testing"

	"go.uber.org/mock/gomock"
)

func TestSave(t *testing.T) {
	ctrl := gomock.NewController(t)
	defer ctrl.Finish()
}
