package rollout

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/the-asmit/nook/internal/apps"
	"github.com/the-asmit/nook/internal/store"
)

// rootImageReason is the failure reason of a deployment refused because
// its image runs as root; rootImageFix tells how to change the Dockerfile.
const (
	rootImageReason = "the image runs as root: add a non-root USER to the Dockerfile and deploy again"
	rootImageFix    = "add these lines at the end of the Dockerfile (Alpine; on Debian or Ubuntu use " +
		"`useradd --uid 10001 app`), make sure the app can write what it needs (for example under /tmp), " +
		"and deploy again:\n    RUN adduser -D -u 10001 app\n    USER 10001\n" +
		"Images like gcr.io/distroless/static:nonroot already have one: USER 65532. " +
		"An instance admin can allow this app to run as root instead (its Settings)."
)

// RunsAsRoot reports whether a container with this image user runs as
// root: no user, "root" or UID 0, with or without a group.
func RunsAsRoot(user string) bool {
	name, _, _ := strings.Cut(strings.TrimSpace(user), ":")
	if name == "" || name == "root" {
		return true
	}
	uid, err := strconv.ParseUint(name, 10, 32)
	return err == nil && uid == 0
}

// refuseRoot fails a built deployment whose image runs as root, before
// anything starts; it reports whether it did. Errors reading the image
// leave the deployment built, so its owner tries again.
func (c *Controller) refuseRoot(ctx context.Context, dep *store.Deployment, app *store.App) (bool, error) {
	if dep.ImageDigest == nil {
		return false, errors.New("built deployment without an image")
	}
	users, err := c.Images.ImageUsers(ctx, apps.RepositoryName(app.WorkspaceID, app.ID), *dep.ImageDigest)
	if err != nil {
		return false, fmt.Errorf("read the image's user: %w", err)
	}
	// Any platform's image counts: the node runs the one of its own.
	i := slices.IndexFunc(users, RunsAsRoot)
	if i < 0 {
		return false, nil
	}
	user := users[i]
	if _, err := c.Store.FailBuilt(ctx, store.FailBuiltParams{ID: dep.ID, Reason: rootImageReason}); err != nil {
		if store.IsNotFound(err) {
			return true, nil // the status changed meanwhile
		}
		return false, fmt.Errorf("refuse root image: %w", err)
	}
	shown := user
	if shown == "" {
		shown = "not set"
	}
	c.Notes.Note(ctx, dep.ID, "", fmt.Sprintf("not released: the image runs as root (USER %s)", shown))
	c.Notes.Note(ctx, dep.ID, "", rootImageFix)
	c.Notes.End(ctx, dep.ID, store.DeploymentStatusFailed)
	return true, nil
}
