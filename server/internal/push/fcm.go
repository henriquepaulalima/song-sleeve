// Package push sends hints to devices that can't keep a connection open (Android,
// §9.5): "changes are available", never data (R-EVT-2). A device that gets one
// catches up through the authenticated API like after any other hint.
package push

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// ErrUnregistered means the token no longer reaches an app (uninstalled, data
// cleared, rotated): its registration is deleted.
var ErrUnregistered = errors.New("push token unregistered")

// Sender delivers one hint to one device token.
type Sender interface {
	Send(ctx context.Context, token string, data map[string]string) error
}

// serviceAccount is the part of a Google service account key FCM needs.
type serviceAccount struct {
	ProjectID   string `json:"project_id"`
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

// FCM sends through the FCM HTTP v1 API with a service account. Access tokens
// are minted with the OAuth 2.0 JWT bearer grant and reused until near expiry.
type FCM struct {
	sa     serviceAccount
	key    *rsa.PrivateKey
	client *http.Client
	// endpoint is the FCM API root (tests point it elsewhere).
	endpoint string

	mu      sync.Mutex
	token   string
	expires time.Time
}

// NewFCM reads a service account key file.
func NewFCM(path string) (*FCM, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var sa serviceAccount
	if err := json.Unmarshal(raw, &sa); err != nil {
		return nil, fmt.Errorf("push: the key file isn't a service account key: %w", err)
	}
	if sa.ProjectID == "" || sa.ClientEmail == "" || sa.PrivateKey == "" {
		return nil, errors.New("push: the key file lacks project_id, client_email or private_key")
	}
	if sa.TokenURI == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}
	block, _ := pem.Decode([]byte(sa.PrivateKey))
	if block == nil {
		return nil, errors.New("push: the private key isn't PEM")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("push: private key: %w", err)
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("push: the private key isn't RSA")
	}
	return &FCM{sa: sa, key: key, client: &http.Client{Timeout: 15 * time.Second}, endpoint: "https://fcm.googleapis.com"}, nil
}

// ProjectID is the Firebase project the key belongs to.
func (f *FCM) ProjectID() string { return f.sa.ProjectID }

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// accessToken returns a cached token or mints a new one (one hour, renewed five
// minutes early).
func (f *FCM) accessToken(ctx context.Context) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.token != "" && time.Now().Before(f.expires) {
		return f.token, nil
	}
	now := time.Now()
	header := b64([]byte(`{"alg":"RS256","typ":"JWT"}`))
	claims, _ := json.Marshal(map[string]any{
		"iss":   f.sa.ClientEmail,
		"scope": "https://www.googleapis.com/auth/firebase.messaging",
		"aud":   f.sa.TokenURI,
		"iat":   now.Unix(),
		"exp":   now.Add(time.Hour).Unix(),
	})
	unsigned := header + "." + b64(claims)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, f.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	form := url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"}, "assertion": {unsigned + "." + b64(sig)}}
	req, err := http.NewRequestWithContext(ctx, "POST", f.sa.TokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := f.client.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	body, _ := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	if res.StatusCode != http.StatusOK || json.Unmarshal(body, &out) != nil || out.AccessToken == "" {
		return "", fmt.Errorf("push: token request failed: %d", res.StatusCode)
	}
	f.token = out.AccessToken
	f.expires = now.Add(time.Duration(out.ExpiresIn)*time.Second - 5*time.Minute)
	return f.token, nil
}

// Send posts one data message: normal priority (no deadline under Doze, §9.5),
// collapsing with earlier undelivered hints of the same kind, kept for a day.
func (f *FCM) Send(ctx context.Context, token string, data map[string]string) error {
	access, err := f.accessToken(ctx)
	if err != nil {
		return err
	}
	msg, _ := json.Marshal(map[string]any{"message": map[string]any{
		"token": token,
		"data":  data,
		"android": map[string]any{
			"priority":     "NORMAL",
			"collapse_key": data["k"],
			"ttl":          "86400s",
		},
	}})
	req, err := http.NewRequestWithContext(ctx, "POST", f.endpoint+"/v1/projects/"+f.sa.ProjectID+"/messages:send", bytes.NewReader(msg))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+access)
	req.Header.Set("Content-Type", "application/json")
	res, err := f.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	switch {
	case res.StatusCode == http.StatusOK:
		return nil
	case res.StatusCode == http.StatusNotFound || bytes.Contains(body, []byte("UNREGISTERED")):
		return ErrUnregistered
	case res.StatusCode == http.StatusBadRequest && bytes.Contains(body, []byte("registration token")):
		// A malformed or foreign token never works.
		return ErrUnregistered
	case res.StatusCode == http.StatusUnauthorized:
		f.mu.Lock()
		f.token = ""
		f.mu.Unlock()
	}
	return fmt.Errorf("push: FCM answered %d", res.StatusCode)
}
