package api

import (
	"encoding/json"
	"net/netip"
	"testing"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/store"
)

func TestAuditEntryViewLeavesOtherWorkspacesOut(t *testing.T) {
	ip := netip.MustParseAddr("192.0.2.7")
	row := store.ListAuditEntriesRow{
		ID: uuid.New(), Action: "app.evict", TargetType: "app", CreatedAt: time.Now(), Ip: &ip,
		Metadata: []byte(`{"slug":"web","node":"node-1","for_app":"0190a1b2-0000-7000-8000-000000000000","idle_seconds":900}`),
	}
	decode := func(v AuditEntryView) map[string]any {
		var m map[string]any
		if err := json.Unmarshal(v.Metadata, &m); err != nil {
			t.Fatal(err)
		}
		return m
	}

	ws := auditEntryView(&row, false)
	if m := decode(ws); m["for_app"] != nil || m["slug"] != "web" || m["idle_seconds"] != float64(900) {
		t.Errorf("workspace view metadata: %v", m)
	}
	if ws.IP != nil || ws.Actor != nil {
		t.Errorf("workspace view: ip %v, actor %v", ws.IP, ws.Actor)
	}

	inst := auditEntryView(&row, true)
	if m := decode(inst); m["for_app"] == nil {
		t.Errorf("instance view lost for_app: %v", m)
	}
	if inst.IP == nil || *inst.IP != "192.0.2.7" {
		t.Errorf("instance view ip: %v", inst.IP)
	}

	email, name, actor := "kim@example.com", "", uuid.New()
	row.ActorUserID, row.ActorEmail, row.ActorName = &actor, &email, &name
	if v := auditEntryView(&row, false); v.Actor == nil || v.Actor.ID != actor || v.Actor.Email != email {
		t.Errorf("actor: %+v", v.Actor)
	}
}
