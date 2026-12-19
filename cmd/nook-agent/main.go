// Command nook-agent runs on every Nook worker node. `nook-agent join`
// enrolls the machine once; `nook-agent run` keeps it connected to the
// control plane (internal/agentcli holds the commands).
package main

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	"github.com/the-asmit/nook/internal/agentcli"
	"github.com/the-asmit/nook/internal/platform/config"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := agentcli.Run(ctx, os.Args[1:], config.OSEnviron(), os.Stdout, os.Stderr)
	stop()
	os.Exit(code)
}
