package api

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apps"
	"github.com/the-asmit/nook/internal/store"
)

// listWorkspaceDatabases lists the databases of a workspace's apps (any
// member).
func (h *V1) listWorkspaceDatabases(c *gin.Context) {
	if h.Databases == nil {
		c.JSON(http.StatusOK, gin.H{"items": []any{}})
		return
	}
	list, err := h.Databases.ListForWorkspace(c.Request.Context(), actor(c), c.Param("slug"))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": list})
}

// WorkspaceUsageView is a workspace with its quota and what it uses.
type WorkspaceUsageView struct {
	Slug      string     `json:"slug"`
	Name      string     `json:"name"`
	Personal  bool       `json:"personal"`
	CreatedAt time.Time  `json:"created_at"`
	Members   int64      `json:"members"`
	Quota     apps.Quota `json:"quota"`
	Usage     UsageView  `json:"usage"`
}

// UsageView is what a workspace uses against its quota.
type UsageView struct {
	Apps int64 `json:"apps"`
	// MemoryMB is what the workspace's running instances reserve.
	MemoryMB  int64 `json:"memory_mb"`
	Databases int64 `json:"databases"`
	// Builds are the builds running now.
	Builds int64 `json:"builds"`
}

// WorkspaceQuotaView is what a workspace uses against its quota, as its
// members see it.
type WorkspaceQuotaView struct {
	Quota apps.Quota `json:"quota"`
	Usage UsageView  `json:"usage"`
}

// getWorkspaceUsage shows a workspace's quota and usage (any member).
func (h *V1) getWorkspaceUsage(c *gin.Context) {
	u, err := h.Apps.Usage(c.Request.Context(), actor(c), c.Param("slug"))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	r := &u.Usage
	c.JSON(http.StatusOK, WorkspaceQuotaView{
		Quota: u.Quota,
		Usage: UsageView{Apps: r.Apps, MemoryMB: r.MemoryMb, Databases: r.Databases, Builds: r.Builds},
	})
}

// listWorkspaceUsage lists every workspace with its quota and usage
// (instance admins).
func (h *V1) listWorkspaceUsage(c *gin.Context) {
	var cur slugCursor
	limit, err := pageParams(c, &cur)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	list, err := h.Apps.ListUsage(c.Request.Context(), cur.Slug, limit+1)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, page(list, limit, func(w *apps.WorkspaceUsage) WorkspaceUsageView {
		r := &w.Row
		return WorkspaceUsageView{
			Slug: r.Slug, Name: r.Name, Personal: r.Personal, CreatedAt: r.CreatedAt, Members: r.Members, Quota: w.Quota,
			Usage: UsageView{Apps: r.Apps, MemoryMB: r.MemoryMb, Databases: r.Databases, Builds: r.Builds},
		}
	}, func(w *apps.WorkspaceUsage) any { return slugCursor{Slug: w.Row.Slug} }))
}

// OverviewView is the installation at a glance (instance admins).
type OverviewView struct {
	Nodes  NodeSummary `json:"nodes"`
	Apps   AppSummary  `json:"apps"`
	Memory MemoryView  `json:"memory"`
	// DatabaseServer is the app database server's state ("" if none runs).
	DatabaseServer string          `json:"database_server"`
	Events         []OverviewEvent `json:"events"`
}

// NodeSummary counts live nodes by state.
type NodeSummary struct {
	Total    int64 `json:"total"`
	Ready    int64 `json:"ready"`
	Draining int64 `json:"draining"`
	Suspect  int64 `json:"suspect"`
	Dead     int64 `json:"dead"`
	Joining  int64 `json:"joining"`
}

// AppSummary counts apps by what they are doing.
type AppSummary struct {
	Total    int64 `json:"total"`
	Running  int64 `json:"running"`
	Sleeping int64 `json:"sleeping"`
	Crashed  int64 `json:"crashed"`
	Stopped  int64 `json:"stopped"`
}

// MemoryView is the cluster's memory: what nodes have, what instances
// reserve, and what sleeping apps released.
type MemoryView struct {
	TotalBytes      int64 `json:"total_bytes"`
	ReservedMB      int64 `json:"reserved_mb"`
	FreedBySleepMB  int64 `json:"freed_by_sleeping_mb"`
	SleepingAppsCnt int64 `json:"sleeping_apps"`
}

// OverviewEvent is a recent node state change or app relocation.
type OverviewEvent struct {
	At time.Time `json:"at"`
	// Kind is "node" (a state change), "failover" (an app moved off a
	// dead node) or "drain" (an app moved off a draining node).
	Kind string `json:"kind"`
	Node string `json:"node"`
	// From and To are the node's states (node events).
	From string `json:"from,omitempty"`
	To   string `json:"to,omitempty"`
	// Reason explains a node event.
	Reason string `json:"reason,omitempty"`
	// App and Workspace name the relocated app.
	App       string `json:"app,omitempty"`
	Workspace string `json:"workspace,omitempty"`
}

// overviewEvents is how many recent events the overview shows.
const overviewEvents = 12

// adminOverview summarizes the installation (instance admins).
func (h *V1) adminOverview(c *gin.Context) {
	ctx := c.Request.Context()
	view, err := h.overview(ctx)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, view)
}

func (h *V1) overview(ctx context.Context) (OverviewView, error) {
	q := h.Store.Queries
	nodes, err := q.SummarizeNodes(ctx)
	if err != nil {
		return OverviewView{}, err
	}
	counts, err := q.CountAppsByState(ctx)
	if err != nil {
		return OverviewView{}, err
	}
	view := OverviewView{
		Nodes: NodeSummary{Total: nodes.Total, Ready: nodes.Ready, Draining: nodes.Draining, Suspect: nodes.Suspect,
			Dead: nodes.Dead, Joining: nodes.Joining},
		Apps: AppSummary{Total: counts.Total, Running: counts.Running, Sleeping: counts.Sleeping, Crashed: counts.Crashed,
			Stopped: counts.Stopped},
		Memory: MemoryView{TotalBytes: nodes.MemoryTotalBytes, ReservedMB: nodes.ReservedMemoryMb,
			FreedBySleepMB: counts.SleepingMemoryMb, SleepingAppsCnt: counts.Sleeping},
		Events: []OverviewEvent{},
	}
	if srv, srvErr := q.CurrentDBServer(ctx); srvErr == nil {
		view.DatabaseServer = string(srv.State)
	} else if !store.IsNotFound(srvErr) {
		return OverviewView{}, srvErr
	}
	events, err := q.ListRecentNodeEvents(ctx, overviewEvents)
	if err != nil {
		return OverviewView{}, err
	}
	moves, err := q.ListRecentRelocations(ctx, overviewEvents)
	if err != nil {
		return OverviewView{}, err
	}
	view.Events = mergeEvents(events, moves, overviewEvents)
	return view, nil
}

// mergeEvents interleaves node events and relocations, newest first.
func mergeEvents(events []store.ListRecentNodeEventsRow, moves []store.ListRecentRelocationsRow, limit int) []OverviewEvent {
	out := make([]OverviewEvent, 0, len(events)+len(moves))
	for i := range events {
		e := &events[i]
		ev := OverviewEvent{At: e.CreatedAt, Kind: "node", Node: e.NodeName, To: string(e.ToStatus), Reason: e.Reason}
		if e.FromStatus != nil {
			ev.From = string(*e.FromStatus)
		}
		out = append(out, ev)
	}
	for i := range moves {
		m := &moves[i]
		if m.CauseAt == nil {
			continue
		}
		out = append(out, OverviewEvent{At: *m.CauseAt, Kind: m.Cause, Node: m.NodeName, App: m.AppSlug, Workspace: m.WorkspaceSlug})
	}
	// Newest first; both lists are short, so a simple insertion sort.
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j].At.After(out[j-1].At); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}
