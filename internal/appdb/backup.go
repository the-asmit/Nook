package appdb

import (
	"context"
	"errors"
	"fmt"

	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/the-asmit/nook/internal/store"
	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// planBackup claims the next base backup when one is due, or takes back a
// claim nobody confirmed for backupConfirmAfter (the leader that sent it
// lost leadership while sending, so it may never have reached the agent).
// Either way the follow-up sends the command.
func (c *Controller) planBackup(ctx context.Context, q *store.Queries, srv *store.AppDbServer) (followUp, error) {
	now := c.now()
	var claimed store.AppDbServer
	var err error
	switch {
	case srv.BackupStartedAt != nil && srv.BackupConfirmedAt == nil:
		claimed, err = q.DBServerBackupReclaim(ctx, store.DBServerBackupReclaimParams{
			ID: srv.ID, Now: &now, UnconfirmedBefore: ptr(now.Add(-backupConfirmAfter)),
		})
	case srv.LastBackupAt == nil || now.Sub(*srv.LastBackupAt) >= c.cfg.BackupInterval:
		claimed, err = q.DBServerBackupStarted(ctx, store.DBServerBackupStartedParams{
			ID: srv.ID, Now: &now, StaleBefore: ptr(now.Add(-backupStale)),
		})
	default:
		return nil, nil
	}
	switch {
	case store.IsNotFound(err):
		return nil, nil // claimed by someone else, or too recently to resend
	case err != nil:
		return nil, fmt.Errorf("claim backup: %w", err)
	}
	return func(ctx context.Context, with With) { c.sendBackup(ctx, with, &claimed) }, nil
}

// sendBackup sends a claimed base backup. The agent accepting it, or
// answering BUSY because this server's backup already runs (a command sent
// before, by this leader or a previous one), confirms the claim; the
// backup's end releases it. Any other failure releases the claim, and the
// next pass tries again.
func (c *Controller) sendBackup(ctx context.Context, with With, srv *store.AppDbServer) {
	cmd := &agentv1.Command{Kind: &agentv1.Command_BackupDatabase{BackupDatabase: &agentv1.BackupDatabaseCommand{
		ServerId: srv.ID.String(), RetainAfter: timestamppb.New(c.now().Add(-c.cfg.Retention)),
	}}}
	res, err := c.Commander.Dispatch(ctx, *srv.NodeID, cmd, dispatchTimeout)
	busy := err == nil && res.GetError().GetCode() == agentv1.CommandErrorCode_COMMAND_ERROR_CODE_BUSY
	if err == nil && res.GetError() != nil && !busy {
		err = errors.New(res.GetError().GetMessage())
	}
	if err == nil {
		confirmErr := with(ctx, func(db DB) error {
			return store.New(db).DBServerBackupConfirmed(ctx, store.DBServerBackupConfirmedParams{ID: srv.ID, StartedAt: srv.BackupStartedAt})
		})
		if confirmErr != nil {
			// A deposed leader cannot write: the claim stays unconfirmed
			// and the next leader sends it again (the agent answers BUSY).
			c.Logger.WarnContext(ctx, "could not record the base backup as started", "error", confirmErr.Error())
		}
		if busy {
			c.Logger.InfoContext(ctx, "base backup already running", "server", srv.ID.String())
		} else {
			c.Logger.InfoContext(ctx, "base backup started", "server", srv.ID.String())
		}
		return
	}
	c.Logger.WarnContext(ctx, "could not start a base backup; retrying", "error", err.Error())
	_ = with(ctx, func(db DB) error {
		return store.New(db).DBServerBackupFinished(ctx, store.DBServerBackupFinishedParams{ID: srv.ID, Ok: false, BackupError: truncate(err.Error(), 1000)})
	})
}
