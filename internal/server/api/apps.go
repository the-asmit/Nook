package api

import (
	"context"
	"net/http"
	"time"
	"uuid"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/apps"
	"github.com/the-asmit/nook/internal/store"
)

// AppView is an app.
type AppView struct {
	ID              uuid.UUID `json:"id"`
	Slug            string    `json:"slug"`
	Name            string    `json:"name"`
	Port            int32     `json:"port"`
	HealthCheckPath string    `json:"health_check_path"`
	MemoryMB        int32     `json:"memory_mb"`
	CPUMillicores   int32     `json:"cpu_millicores"`
	// StartupTimeoutSeconds bounds how long a new instance may take to
	// pass its health check.
	StartupTimeoutSeconds int32 `json:"startup_timeout_seconds"`
	ReadOnlyRootfs        bool  `json:"read_only_rootfs"`
	// DesiredState is "running" or "stopped".
	DesiredState string `json:"desired_state"`
	// URL is where visitors open the app (through the gateway).
	URL string `json:"url"`
	// AccessMode is workspace, restricted or public.
	AccessMode string `json:"access_mode"`
	// SleepAfter is how long the app may go without requests before it
	// sleeps ("15m"), or "never".
	SleepAfter string `json:"sleep_after"`
	// RunAsRootAllowed reports that an instance admin let the app's image
	// run as root (other apps' root images are refused at release).
	RunAsRootAllowed bool `json:"run_as_root_allowed"`
	// Deployments is how many deployments the app has had.
	Deployments int32     `json:"deployments"`
	CreatedAt   time.Time `json:"created_at"`
}

func (h *V1) appView(ws string, a *store.App) AppView {
	return AppView{
		URL: h.AppsBase.URL(ws, a.Slug), AccessMode: string(a.AccessMode),
		ID: a.ID, Slug: a.Slug, Name: a.Name, Port: a.Port, HealthCheckPath: a.HealthCheckPath,
		MemoryMB: a.MemoryMb, CPUMillicores: a.CpuMillicores, StartupTimeoutSeconds: a.StartupTimeoutSeconds,
		ReadOnlyRootfs: a.ReadOnlyRootfs, DesiredState: string(a.DesiredState), SleepAfter: apps.FormatSleepAfter(a.SleepAfterSeconds),
		Deployments: a.NextDeploymentNumber - 1, CreatedAt: a.CreatedAt, RunAsRootAllowed: a.RunAsRootAllowed,
	}
}

// AppDetailView is an app with what runs it.
type AppDetailView struct {
	AppView
	// LiveDeployment is the number of the deployment serving the app.
	LiveDeployment *int32 `json:"live_deployment"`
	// Health summarizes the app: "running", "starting", "unhealthy"
	// (restarting after crashes), "crashed", "sleeping", "waking",
	// "stopped" or "not_deployed".
	Health   string        `json:"health"`
	Instance *InstanceView `json:"instance"`
	// SleepingSince and SleepReason ("idle", or "evicted" to make room for
	// another app) are set while the app sleeps.
	SleepingSince *time.Time `json:"sleeping_since"`
	SleepReason   string     `json:"sleep_reason,omitempty"`
	// LastRequestAt is when the gateways last saw a request for the app.
	LastRequestAt *time.Time `json:"last_request_at"`
}

func (h *V1) appDetailView(ctx context.Context, ws string, rt *apps.Runtime) AppDetailView {
	v := AppDetailView{AppView: h.appView(ws, &rt.App), Instance: instanceView(rt.Instance), Health: "not_deployed",
		SleepingSince: rt.App.SleepingSince, SleepReason: rt.App.SleepReason, LastRequestAt: rt.App.LastRequestAt}
	if h.LastRequest != nil {
		if t := h.LastRequest(ctx, rt.App.ID); t != nil && (v.LastRequestAt == nil || t.After(*v.LastRequestAt)) {
			v.LastRequestAt = t
		}
	}
	if rt.Live != nil {
		v.LiveDeployment = &rt.Live.Number
	}
	var state *store.InstanceState
	if rt.Instance != nil {
		state = &rt.Instance.State
	}
	v.Health = h.health(ctx, &rt.App, rt.Live != nil, state, true)
	return v
}

// health summarizes an app from its desired state, whether a deployment
// is live and the state of the live deployment's newest instance; with
// checkDatabase, a running app whose database server is down reports
// that instead.
func (h *V1) health(ctx context.Context, app *store.App, live bool, instance *store.InstanceState, checkDatabase bool) string {
	health := "not_deployed"
	waking := app.WakeRequestedAt != nil && (instance == nil || *instance != store.InstanceStateHealthy)
	switch {
	case app.DesiredState == store.AppDesiredStateStopped:
		health = "stopped"
	case !live:
	case app.SleepingSince != nil:
		health = "sleeping"
	case waking:
		health = "waking"
	case instance == nil:
		health = "starting"
	default:
		switch *instance {
		case store.InstanceStateHealthy:
			health = "running"
		case store.InstanceStateStarting:
			health = "starting"
		case store.InstanceStateUnhealthy:
			health = "unhealthy"
		case store.InstanceStateCrashed, store.InstanceStateFailed:
			health = "crashed"
		default:
			health = "stopped"
		}
	}
	// A running app whose database server is down cannot do its work.
	if checkDatabase && h.Databases != nil && (health == "running" || health == "starting" || health == "unhealthy") && h.Databases.Unavailable(ctx, app.ID) {
		health = "database_unavailable"
	}
	return health
}

// AppListItem is an app in the apps list, with its health and newest
// deployment.
type AppListItem struct {
	AppView
	// Health is as in the app's detail view.
	Health         string `json:"health"`
	LiveDeployment *int32 `json:"live_deployment"`
	// LatestDeployment is the newest deployment (null before the first).
	LatestDeployment *DeploymentSummary `json:"latest_deployment"`
}

// DeploymentSummary is the newest deployment of an app.
type DeploymentSummary struct {
	Number    int32     `json:"number"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
	// CreatedBy is the email of who started it (null if Nook did).
	CreatedBy *string `json:"created_by"`
	// NookCause says why Nook made the release ("" when a person did).
	NookCause string `json:"nook_cause"`
}

func (h *V1) appListItem(ctx context.Context, ws string, row *store.ListAppSummariesRow) AppListItem {
	v := AppListItem{AppView: h.appView(ws, &row.App), LiveDeployment: row.LiveNumber}
	// Only an app with a ready database can be held up by the server.
	v.Health = h.health(ctx, &row.App, row.LiveNumber != nil, row.LiveInstanceState, row.HasReadyDatabase)
	if row.LatestNumber != nil && row.LatestStatus != nil && row.LatestCreatedAt != nil {
		v.LatestDeployment = &DeploymentSummary{
			Number: *row.LatestNumber, Status: string(*row.LatestStatus), CreatedAt: *row.LatestCreatedAt, CreatedBy: row.LatestCreatedBy,
		}
		if row.LatestNookCause != nil {
			v.LatestDeployment.NookCause = *row.LatestNookCause
		}
	}
	return v
}

// CreateAppRequest creates an app; omitted settings take the defaults.
type CreateAppRequest struct {
	Slug            string `json:"slug"`
	Name            string `json:"name"`
	Port            int32  `json:"port"`
	HealthCheckPath string `json:"health_check_path"`
	MemoryMB        int32  `json:"memory_mb"`
	CPUMillicores   int32  `json:"cpu_millicores"`
	// StartupTimeoutSeconds defaults to 60, up to the instance's maximum.
	StartupTimeoutSeconds int32 `json:"startup_timeout_seconds"`
	ReadOnlyRootfs        bool  `json:"read_only_rootfs"`
	// SleepAfter is a duration ("15m") or "never"; default 15m.
	SleepAfter string `json:"sleep_after"`
}

// UpdateAppRequest changes an app's settings; omitted fields stay.
type UpdateAppRequest struct {
	Port                  *int32  `json:"port"`
	HealthCheckPath       *string `json:"health_check_path"`
	MemoryMB              *int32  `json:"memory_mb"`
	CPUMillicores         *int32  `json:"cpu_millicores"`
	StartupTimeoutSeconds *int32  `json:"startup_timeout_seconds"`
	ReadOnlyRootfs        *bool   `json:"read_only_rootfs"`
	SleepAfter            *string `json:"sleep_after"`
}

type slugCursor struct {
	Slug string `json:"s"`
}

func (h *V1) listApps(c *gin.Context) {
	var cur slugCursor
	limit, err := pageParams(c, &cur)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	list, err := h.Apps.List(c.Request.Context(), actor(c), c.Param("slug"), cur.Slug, limit+1)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	ctx := c.Request.Context()
	c.JSON(http.StatusOK, page(list, limit, func(row *store.ListAppSummariesRow) AppListItem { return h.appListItem(ctx, c.Param("slug"), row) },
		func(row *store.ListAppSummariesRow) any { return slugCursor{Slug: row.App.Slug} }))
}

func (h *V1) createApp(c *gin.Context) {
	var req CreateAppRequest
	if !decodeJSON(c, &req) {
		return
	}
	app, err := h.Apps.Create(c.Request.Context(), actor(c), c.Param("slug"), &apps.Spec{
		Slug: req.Slug, Name: req.Name, Port: req.Port, HealthCheckPath: req.HealthCheckPath,
		MemoryMB: req.MemoryMB, CPUMillicores: req.CPUMillicores,
		StartupTimeoutSeconds: req.StartupTimeoutSeconds, ReadOnlyRootfs: req.ReadOnlyRootfs, SleepAfter: req.SleepAfter,
	})
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusCreated, h.appView(c.Param("slug"), &app))
}

func (h *V1) getApp(c *gin.Context) {
	rt, err := h.Apps.GetRuntime(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app"))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, h.appDetailView(c.Request.Context(), c.Param("slug"), &rt))
}

// wakeApp wakes a sleeping app (any member); 202 while it starts.
func (h *V1) wakeApp(c *gin.Context) {
	ctx := c.Request.Context()
	rt, err := h.Apps.GetRuntime(ctx, actor(c), c.Param("slug"), c.Param("app"))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	switch {
	case rt.App.DesiredState == store.AppDesiredStateStopped:
		writeError(c, h.Logger, apperr.Conflict("app_stopped", "the app is stopped; start it with nook apps start"))
		return
	case rt.Live == nil:
		writeError(c, h.Logger, apperr.Conflict("not_deployed", "the app has not been deployed yet"))
		return
	}
	if _, err = h.Releases.WakeApp(ctx, rt.App.ID); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	if rt, err = h.Apps.GetRuntime(ctx, actor(c), c.Param("slug"), c.Param("app")); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusAccepted, h.appDetailView(ctx, c.Param("slug"), &rt))
}

func (h *V1) updateApp(c *gin.Context) {
	var req UpdateAppRequest
	if !decodeJSON(c, &req) {
		return
	}
	if _, err := h.Apps.Update(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app"), apps.Settings{
		Port: req.Port, HealthCheckPath: req.HealthCheckPath, MemoryMB: req.MemoryMB, CPUMillicores: req.CPUMillicores,
		StartupTimeoutSeconds: req.StartupTimeoutSeconds, ReadOnlyRootfs: req.ReadOnlyRootfs, SleepAfter: req.SleepAfter,
	}); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	h.getApp(c)
}

func (h *V1) stopApp(c *gin.Context) {
	if _, err := h.Apps.Stop(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app")); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	h.getApp(c)
}

func (h *V1) startApp(c *gin.Context) {
	if _, err := h.Apps.Start(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app")); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	h.getApp(c)
}

func (h *V1) deleteApp(c *gin.Context) {
	if err := h.Apps.Delete(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app")); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// QuotaRequest sets a workspace's quota.
type QuotaRequest struct {
	MaxApps             *int32 `json:"max_apps"`
	MaxConcurrentBuilds *int32 `json:"max_concurrent_builds"`
	// MaxMemoryMB is optional; omitted keeps the current memory quota.
	MaxMemoryMB *int32 `json:"max_memory_mb"`
	// MaxDatabases is optional: omitted keeps the current value.
	MaxDatabases *int32 `json:"max_databases"`
}

func (h *V1) getQuota(c *gin.Context) {
	q, err := h.Apps.GetQuota(c.Request.Context(), c.Param("slug"))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, q)
}

func (h *V1) setQuota(c *gin.Context) {
	var req QuotaRequest
	if !decodeJSON(c, &req) {
		return
	}
	if req.MaxApps == nil || req.MaxConcurrentBuilds == nil {
		writeError(c, h.Logger, apperr.Invalid("invalid_body", `"max_apps" and "max_concurrent_builds" are required`))
		return
	}
	q, err := h.Apps.SetQuota(c.Request.Context(), actor(c), c.Param("slug"), *req.MaxApps, *req.MaxConcurrentBuilds, req.MaxMemoryMB, req.MaxDatabases)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, q)
}
