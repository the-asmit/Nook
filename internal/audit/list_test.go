package audit

import (
	"strings"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/apperr"
)

func TestFilterValidate(t *testing.T) {
	now := time.Now()
	later := now.Add(time.Hour)
	valid := []Filter{
		{},
		{Action: "deployment.rollback"},
		{Action: "join_token"},
		{App: "leave-tracker"},
		{ActorEmail: "kim@example.com"},
		{Since: &now, Until: &later},
		{Since: &now},
	}
	for _, f := range valid {
		if err := f.Validate(); err != nil {
			t.Errorf("%+v: %v", f, err)
		}
	}
	invalid := map[string]Filter{
		"invalid_action": {Action: "Deployment.rollback"},
		"invalid_app":    {App: "-web"},
		"invalid_actor":  {ActorEmail: strings.Repeat("a", 255)},
		"invalid_range":  {Since: &later, Until: &now},
	}
	for code, f := range invalid {
		e, ok := apperr.As(f.Validate())
		if !ok || e.Kind != apperr.KindInvalid || e.Code != code {
			t.Errorf("%+v: %v, want %s", f, e, code)
		}
	}
	for _, action := range []string{"a.b.c", "app.", ".create", "app create", strings.Repeat("a", 33)} {
		f := Filter{Action: action}
		if f.Validate() == nil {
			t.Errorf("action %q accepted", action)
		}
	}
	same := Filter{Since: &now, Until: &now}
	if same.Validate() == nil {
		t.Error("an empty range was accepted")
	}
}
