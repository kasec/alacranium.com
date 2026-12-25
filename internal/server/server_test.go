package server_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/kasec/alacranium.com/internal/server"
)

func testFS() fstest.MapFS {
	return fstest.MapFS{
		"static/index.html": {
			Data: []byte(`<!doctype html><html><head><link rel="stylesheet" href="/assets/styles.css?v=__ASSET_VERSION__"><!--__UMAMI_SCRIPT__--></head><body>Alacranium</body></html>`),
		},
		"static/assets/styles.css": {
			Data: []byte(`body { margin: 0; }`),
		},
		"static/assets/layers/s1-scene-3840.webp": {
			Data: []byte(`RIFF`),
		},
	}
}

func fetchToken(t *testing.T, h http.Handler) string {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/contact/token", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for token, got %d: %s", rec.Code, rec.Body.String())
	}
	var out struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || out.Token == "" {
		t.Fatalf("expected non-empty token, got %s", rec.Body.String())
	}
	return out.Token
}

func TestHealthEndpoint(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:              "abc123",
		UmamiWebsiteID:       "umami-id-1",
		UmamiRecorderEnabled: true,
		StaticFS:             testFS(),
	})

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`"abc123"`,
		`"telemetry_enabled":true`,
		`"performance":true`,
		`"errors":true`,
		`"recorder":true`,
		`"contact_metrics"`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("expected health body to contain %s, got: %s", want, body)
		}
	}
}

func TestIndexCachingAndStamping(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:              "sha-42",
		UmamiWebsiteID:       "site-uuid-123",
		UmamiRecorderEnabled: true,
		StaticFS:             testFS(),
	})

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "no-store") {
		t.Fatalf("expected no-store cache header on index, got %q", cc)
	}
	body := rec.Body.String()
	for _, want := range []string{
		"/assets/styles.css?v=sha-42",
		`data-website-id="site-uuid-123"`,
		`data-performance="true"`,
		`data-errors="true"`,
		`data-release="sha-42"`,
		`data-do-not-track="true"`,
		`https://pulse.alacranium.com/recorder.js`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("expected index body to contain %s, got: %s", want, body)
		}
	}
}

func TestStaticAssetImmutableHeaders(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:  "sha-42",
		StaticFS: testFS(),
	})

	for _, u := range []string{"/assets/styles.css?v=sha-42", "/assets/layers/s1-scene-3840.webp"} {
		req := httptest.NewRequest(http.MethodGet, u, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: expected 200, got %d", u, rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
			t.Fatalf("%s: expected immutable cache header, got %q", u, cc)
		}
	}
}

func TestContactValidationAndPersistence(t *testing.T) {
	storagePath := filepath.Join(t.TempDir(), "inquiries.jsonl")
	h := server.NewHandler(server.Config{
		StaticFS:           testFS(),
		DisableMinDwell:    true,
		ContactStoragePath: storagePath,
	})

	// 1. Invalid payload with valid token -> 422
	tok1 := fetchToken(t, h)
	badBody, _ := json.Marshal(server.ContactRequest{
		Name:    "A",
		Email:   "not-an-email",
		Message: "short",
		Lang:    "es",
		Token:   tok1,
	})
	req := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(badBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 on invalid contact, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp server.ContactResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(resp.Errors) != 3 {
		t.Fatalf("expected 3 validation errors, got %v", resp.Errors)
	}

	// 2. Valid payload with fresh token -> 200 + written to JSONL storage
	tok2 := fetchToken(t, h)
	goodBody, _ := json.Marshal(server.ContactRequest{
		Name:    "Azael",
		Email:   "team@alacranium.com",
		Project: "Designobo",
		Message: "We want to rebuild our public catalog with Go and Datastar.",
		Lang:    "en",
		Token:   tok2,
	})
	req2 := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(goodBody))
	req2.Header.Set("Content-Type", "application/json")
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, req2)

	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 on valid contact, got %d: %s", rec2.Code, rec2.Body.String())
	}

	saved, err := os.ReadFile(storagePath)
	if err != nil {
		t.Fatalf("expected inquiry file written: %v", err)
	}
	if !strings.Contains(string(saved), `"email":"team@alacranium.com"`) {
		t.Fatalf("unexpected persisted inquiry: %s", string(saved))
	}

	// 3. Replaying tok2 must be rejected (400)
	reqReplay := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(goodBody))
	reqReplay.Header.Set("Content-Type", "application/json")
	recReplay := httptest.NewRecorder()
	h.ServeHTTP(recReplay, reqReplay)
	if recReplay.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on replayed token, got %d", recReplay.Code)
	}
}

func TestContactAntiBotDefenses(t *testing.T) {
	storagePath := filepath.Join(t.TempDir(), "inquiries.jsonl")
	h := server.NewHandler(server.Config{
		StaticFS:           testFS(),
		MinFormDwell:       2 * time.Second,
		RateLimitMax:       2,
		RateLimitWindow:    time.Minute,
		ContactStoragePath: storagePath,
	})

	// 1. Cross-origin POST -> 403 Forbidden
	reqOrigin := httptest.NewRequest(http.MethodPost, "/api/contact", strings.NewReader(`{}`))
	reqOrigin.Header.Set("Content-Type", "application/json")
	reqOrigin.Header.Set("Origin", "https://evil-bot.example")
	recOrigin := httptest.NewRecorder()
	h.ServeHTTP(recOrigin, reqOrigin)
	if recOrigin.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on cross-origin post, got %d", recOrigin.Code)
	}

	// 2. Honeypot filled -> silent 200 OK, NOT persisted to disk
	hpBody, _ := json.Marshal(server.ContactRequest{
		Name:    "Spam Bot",
		Email:   "bot@spam.example",
		Message: "Buy cheap links now from our automated bot.",
		Website: "https://spam.example",
	})
	reqHP := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(hpBody))
	reqHP.Header.Set("Content-Type", "application/json")
	reqHP.Header.Set("CF-Connecting-IP", "198.51.100.10")
	recHP := httptest.NewRecorder()
	h.ServeHTTP(recHP, reqHP)
	if recHP.Code != http.StatusOK {
		t.Fatalf("expected silent 200 on honeypot, got %d", recHP.Code)
	}
	if _, err := os.Stat(storagePath); !os.IsNotExist(err) {
		t.Fatalf("honeypot submission must never be persisted")
	}

	// 3. Instant submit with valid token (< 2s dwell) -> 400 Bad Request
	tok := fetchToken(t, h)
	fastBody, _ := json.Marshal(server.ContactRequest{
		Name:    "Fast Bot",
		Email:   "fast@bot.example",
		Message: "Submitted in 10 milliseconds without human typing.",
		Token:   tok,
	})
	reqFast := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(fastBody))
	reqFast.Header.Set("Content-Type", "application/json")
	reqFast.Header.Set("CF-Connecting-IP", "198.51.100.10")
	recFast := httptest.NewRecorder()
	h.ServeHTTP(recFast, reqFast)
	if recFast.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on sub-dwell submit, got %d", recFast.Code)
	}

	// 4. Third request from same CF-Connecting-IP (RateLimitMax=2) -> 429 Too Many Requests
	reqRate := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(fastBody))
	reqRate.Header.Set("Content-Type", "application/json")
	reqRate.Header.Set("CF-Connecting-IP", "198.51.100.10")
	recRate := httptest.NewRecorder()
	h.ServeHTTP(recRate, reqRate)
	if recRate.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on rate-limited IP, got %d", recRate.Code)
	}
	if recRate.Header().Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429")
	}

	// 5. Verify /health exposes anti-bot security counters
	reqHealth := httptest.NewRequest(http.MethodGet, "/health", nil)
	recHealth := httptest.NewRecorder()
	h.ServeHTTP(recHealth, reqHealth)
	var healthPayload struct {
		ContactMetrics map[string]uint64 `json:"contact_metrics"`
	}
	if err := json.Unmarshal(recHealth.Body.Bytes(), &healthPayload); err != nil {
		t.Fatalf("decode health: %v", err)
	}
	if healthPayload.ContactMetrics["origin_blocked"] != 1 ||
		healthPayload.ContactMetrics["honeypot_blocked"] != 1 ||
		healthPayload.ContactMetrics["token_rejected"] != 1 ||
		healthPayload.ContactMetrics["rate_limited"] != 1 ||
		healthPayload.ContactMetrics["tokens_issued"] != 1 {
		t.Fatalf("unexpected contact_metrics: %+v", healthPayload.ContactMetrics)
	}
}
