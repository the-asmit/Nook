package password

import (
	"bufio"
	"bytes"
	"compress/gzip"
	_ "embed"
	"errors"
	"slices"
	"strings"
	"sync"
	"unicode/utf8"
)

// Length limits, in characters: long enough to resist guessing, short
// enough that hashing stays cheap for the server.
const (
	MinLength = 12
	MaxLength = 128
)

// Policy refusals; each message is shown to the person choosing.
var (
	ErrTooShort = errors.New("use at least 12 characters")
	ErrTooLong  = errors.New("use at most 128 characters")
	ErrCommon   = errors.New("this password is too common; choose one nobody else is likely to use")
	ErrIsEmail  = errors.New("do not use your email address (or its name part) in the password")
)

// The common passwords of 12 characters or more (shorter ones are refused
// anyway), lowercased: from the UK NCSC's 100,000 most used passwords in
// breach data and the xato-net 1,000,000 list, as published in SecLists
// (MIT license, https://github.com/danielmiessler/SecLists).
//
//go:embed common.txt.gz
var commonGz []byte

var (
	commonOnce sync.Once
	common     []string // sorted
)

func commonList() []string {
	commonOnce.Do(func() {
		zr, err := gzip.NewReader(bytes.NewReader(commonGz))
		if err != nil {
			return
		}
		sc := bufio.NewScanner(zr)
		for sc.Scan() {
			if w := sc.Text(); w != "" {
				common = append(common, w)
			}
		}
		slices.Sort(common)
	})
	return common
}

// CommonCount is how many common passwords the policy knows (a test checks
// the list loaded).
func CommonCount() int { return len(commonList()) }

// Check reports why pw is not acceptable for the account with email, or
// nil.
func Check(pw, email string) error {
	switch n := utf8.RuneCountInString(pw); {
	case n < MinLength:
		return ErrTooShort
	case n > MaxLength:
		return ErrTooLong
	}
	lower := strings.ToLower(strings.TrimSpace(pw))
	if usesEmail(lower, strings.ToLower(strings.TrimSpace(email))) {
		return ErrIsEmail
	}
	if _, found := slices.BinarySearch(commonList(), lower); found {
		return ErrCommon
	}
	return nil
}

// usesEmail reports whether a lower-case password contains the whole
// address or is its name part (the first thing a guesser tries for an
// account they know the address of).
func usesEmail(pw, email string) bool {
	if email == "" {
		return false
	}
	local, _, _ := strings.Cut(email, "@")
	return strings.Contains(pw, email) || pw == local
}
