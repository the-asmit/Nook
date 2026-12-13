package mail

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/textproto"
	"strconv"
	"strings"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	goredis "github.com/redis/go-redis/v9"

	"github.com/the-asmit/nook/internal/secrets"
)

// Queue keys: one stream, one consumer group of every control-plane
// instance's worker.
const (
	queueStream = "nook:mail:queue"
	queueGroup  = "mailers"
	// queueMax bounds the stream; far more than a burst of sign-ups.
	queueMax = 100000
)

// Retries: an unsent message is taken up again after retryAfter, until it
// was tried maxAttempts times (about an hour), then dropped. Links in
// Nook's emails expire within a day anyway.
const (
	retryAfter  = time.Minute
	maxAttempts = 60
	readBlock   = 5 * time.Second
	batch       = 10
)

// Queue enqueues messages sealed with the master key (they can carry a
// sign-up or reset link, which must not sit readable in Redis).
type Queue struct {
	redis   *goredis.Client
	keyring *secrets.Keyring
}

// NewQueue returns the queue.
func NewQueue(rdb *goredis.Client, keyring *secrets.Keyring) *Queue {
	return &Queue{redis: rdb, keyring: keyring}
}

// Enqueue stores m for delivery; it returns once Redis has it.
func (q *Queue) Enqueue(ctx context.Context, m *Message) error {
	data, err := json.Marshal(m)
	if err != nil {
		return fmt.Errorf("encode the email: %w", err)
	}
	id := strings.ToLower(rand.Text())
	sealed, version, err := q.keyring.Seal(secrets.MailAAD(id), data)
	if err != nil {
		return fmt.Errorf("seal the email: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	err = q.redis.XAdd(ctx, &goredis.XAddArgs{
		Stream: queueStream, MaxLen: queueMax, Approx: true,
		Values: map[string]any{"i": id, "v": version, "c": base64.StdEncoding.EncodeToString(sealed)},
	}).Err()
	if err != nil {
		return fmt.Errorf("queue the email: %w", err)
	}
	return nil
}

// sender delivers one message.
type sender interface {
	Send(ctx context.Context, m *Message) error
}

// Worker delivers queued messages.
type Worker struct {
	queue    *Queue
	sender   sender
	consumer string
	logger   *slog.Logger
	sent     *prometheus.CounterVec
	// retryAfter is how long a failed message waits (retryAfter by default).
	retryAfter time.Duration
}

// NewWorker returns a worker named consumer (the instance ID).
func NewWorker(q *Queue, s sender, consumer string, logger *slog.Logger, reg prometheus.Registerer) (*Worker, error) {
	sent := prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "nook_mail_messages_total", Help: "Emails by kind and outcome: sent, failed (retried later) or dropped (gave up, or refused for good).",
	}, []string{"kind", "result"})
	if err := reg.Register(sent); err != nil {
		return nil, fmt.Errorf("register mail metrics: %w", err)
	}
	return &Worker{queue: q, sender: s, consumer: consumer, logger: logger, sent: sent, retryAfter: retryAfter}, nil
}

// Run delivers messages until ctx ends: first those whose last attempt
// failed long enough ago, then new ones.
func (w *Worker) Run(ctx context.Context) {
	rdb := w.queue.redis
	if !w.prepare(ctx) {
		return
	}
	for ctx.Err() == nil {
		retry, _, err := rdb.XAutoClaim(ctx, &goredis.XAutoClaimArgs{
			Stream: queueStream, Group: queueGroup, Consumer: w.consumer, MinIdle: w.retryAfter, Start: "0", Count: batch,
		}).Result()
		if err != nil && ctx.Err() == nil {
			w.readFailed(ctx, err)
		}
		for i := range retry {
			w.deliver(ctx, &retry[i])
		}
		streams, err := rdb.XReadGroup(ctx, &goredis.XReadGroupArgs{
			Group: queueGroup, Consumer: w.consumer, Streams: []string{queueStream, ">"}, Count: batch, Block: readBlock,
		}).Result()
		switch {
		case errors.Is(err, goredis.Nil):
			continue
		case err != nil:
			if ctx.Err() == nil {
				w.readFailed(ctx, err)
				sleep(ctx, readBlock)
			}
			continue
		}
		for _, s := range streams {
			for i := range s.Messages {
				w.deliver(ctx, &s.Messages[i])
			}
		}
	}
}

// prepare creates the stream and the consumer group, retrying until it
// works or ctx ends.
func (w *Worker) prepare(ctx context.Context) bool {
	for ctx.Err() == nil {
		err := w.queue.redis.XGroupCreateMkStream(ctx, queueStream, queueGroup, "0").Err()
		if err == nil || strings.Contains(err.Error(), "BUSYGROUP") {
			return true
		}
		w.logger.WarnContext(ctx, "could not prepare the mail queue; retrying", "error", err.Error())
		if !sleep(ctx, readBlock) {
			return false
		}
	}
	return false
}

// readFailed logs a failed read, and creates the group again when Redis
// lost it (a flush, or a replica promoted without it): otherwise queued
// emails would never be read.
func (w *Worker) readFailed(ctx context.Context, err error) {
	w.logger.WarnContext(ctx, "could not read the mail queue", "error", err.Error())
	if strings.HasPrefix(err.Error(), "NOGROUP") {
		w.prepare(ctx)
	}
}

// sendError describes a failed delivery for the log without the
// recipient's address, which SMTP replies often quote.
func sendError(err error) string {
	var reply *textproto.Error
	if errors.As(err, &reply) {
		return "SMTP reply " + strconv.Itoa(reply.Code)
	}
	return err.Error()
}

// deliver sends one entry; it is removed once sent or given up on, and
// left pending (retried after retryAfter) when sending failed. Logs never
// carry the recipient or the content.
func (w *Worker) deliver(ctx context.Context, e *goredis.XMessage) {
	rdb := w.queue.redis
	done := func() {
		doneCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		// An entry left behind is delivered again, so a failure is worth a line.
		if err := rdb.XAck(doneCtx, queueStream, queueGroup, e.ID).Err(); err != nil {
			w.logger.WarnContext(ctx, "acknowledge a queued email; it may be sent again", "entry", e.ID, "error", err.Error())
		}
		if err := rdb.XDel(doneCtx, queueStream, e.ID).Err(); err != nil {
			w.logger.WarnContext(ctx, "remove a queued email", "entry", e.ID, "error", err.Error())
		}
	}
	m, err := w.open(e)
	if err != nil {
		w.logger.ErrorContext(ctx, "dropped an unreadable queued email", "entry", e.ID, "error", err.Error())
		w.sent.WithLabelValues("unknown", "dropped").Inc()
		done()
		return
	}
	kind := m.Kind
	if !KnownKind(kind) {
		kind = "unknown" // keeps the metric's labels bounded
	}
	attempts, err := w.attempts(ctx, e.ID)
	if err != nil {
		// Unknown attempts: send anyway; the next delivery checks again.
		w.logger.WarnContext(ctx, "count an email's attempts", "entry", e.ID, "kind", kind, "error", err.Error())
	} else if attempts > maxAttempts {
		w.logger.ErrorContext(ctx, "gave up on an email after an hour of failures (see the earlier lines for this entry)",
			"entry", e.ID, "kind", kind, "attempts", attempts)
		w.sent.WithLabelValues(kind, "dropped").Inc()
		done()
		return
	}
	if err := w.sender.Send(ctx, &m); err != nil {
		if Permanent(err) {
			w.logger.ErrorContext(ctx, "dropped an email the server refused for good", "entry", e.ID, "kind", kind, "error", sendError(err))
			w.sent.WithLabelValues(kind, "dropped").Inc()
			done()
			return
		}
		w.logger.WarnContext(ctx, "could not send an email; retrying", "entry", e.ID, "kind", kind, "attempts", attempts, "error", sendError(err))
		w.sent.WithLabelValues(kind, "failed").Inc()
		return
	}
	w.sent.WithLabelValues(kind, "sent").Inc()
	done()
}

// open unseals an entry.
func (w *Worker) open(e *goredis.XMessage) (Message, error) {
	id, _ := e.Values["i"].(string)
	vs, _ := e.Values["v"].(string)
	cs, _ := e.Values["c"].(string)
	version, err := strconv.Atoi(vs)
	if err != nil || id == "" {
		return Message{}, errors.New("malformed entry")
	}
	sealed, err := base64.StdEncoding.DecodeString(cs)
	if err != nil {
		return Message{}, errors.New("malformed entry")
	}
	data, err := w.queue.keyring.Open(version, secrets.MailAAD(id), sealed)
	if err != nil {
		return Message{}, fmt.Errorf("open: %w", err)
	}
	var m Message
	if err := json.Unmarshal(data, &m); err != nil {
		return Message{}, fmt.Errorf("decode: %w", err)
	}
	return m, nil
}

// attempts is how often the entry was delivered to a worker.
func (w *Worker) attempts(ctx context.Context, id string) (int64, error) {
	p, err := w.queue.redis.XPendingExt(ctx, &goredis.XPendingExtArgs{Stream: queueStream, Group: queueGroup, Start: id, End: id, Count: 1}).Result()
	if err != nil {
		return 0, fmt.Errorf("read the pending entry: %w", err)
	}
	if len(p) == 0 {
		return 0, errors.New("the entry is no longer pending")
	}
	return p[0].RetryCount, nil
}

func sleep(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
