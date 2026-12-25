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
			Data: []byte(`<!doctype html><html lang="__HTML_LANG__"><head><title>__META_TITLE__</title><meta name="description" content="__META_DESCRIPTION__" /><link rel="canonical" href="__CANONICAL_URL__" /><meta property="og:locale" content="__OG_LOCALE__" /><meta property="og:locale:alternate" content="__OG_LOCALE_ALT__" /><link rel="stylesheet" href="/assets/styles.css?v=__ASSET_VERSION__"><!--__UMAMI_SCRIPT__--></head><body>Alacranium</body></html>`),
		},
		"static/llms.txt": {
			Data: []byte("# Alacranium\n\n> Self-hosted engineering studio.\n"),
		},
		"static/llms-full.txt": {
			Data: []byte("# Alacranium Full Knowledge Base\n"),
		},
		"static/robots.txt": {
			Data: []byte("User-agent: *\nAllow: /\nSitemap: https://alacranium.com/sitemap.xml\n"),
		},
		"static/sitemap.xml": {
			Data: []byte(`<?xml version="1.0" encoding="UTF-8"?><urlset></urlset>`),
		},
		"static/site.webmanifest": {
			Data: []byte(`{"name":"Alacranium"}`),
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

func TestSEOAndAgentEndpoints(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:  "seo-1",
		StaticFS: testFS(),
	})

	cases := []struct {
		path string
		ct   string
		body string
	}{
		{"/llms.txt", "text/markdown", "# Alacranium"},
		{"/.well-known/llms.txt", "text/markdown", "# Alacranium"},
		{"/llms-full.txt", "text/markdown", "Full Knowledge Base"},
		{"/robots.txt", "text/plain", "Sitemap:"},
		{"/sitemap.xml", "application/xml", "<urlset>"},
		{"/site.webmanifest", "application/manifest+json", `"Alacranium"`},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: expected 200, got %d", tc.path, rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, tc.ct) {
			t.Fatalf("%s: expected Content-Type %q, got %q", tc.path, tc.ct, ct)
		}
		if !strings.Contains(rec.Body.String(), tc.body) {
			t.Fatalf("%s: expected body containing %q, got %q", tc.path, tc.body, rec.Body.String())
		}
	}

	// Agent Markdown Content Negotiation via Accept header
	reqMD := httptest.NewRequest(http.MethodGet, "/", nil)
	reqMD.Header.Set("Accept", "text/markdown, text/html;q=0.5")
	recMD := httptest.NewRecorder()
	h.ServeHTTP(recMD, reqMD)
	if recMD.Code != http.StatusOK || !strings.Contains(recMD.Header().Get("Content-Type"), "text/markdown") {
		t.Fatalf("expected text/markdown negotiation on /, got %d %q", recMD.Code, recMD.Header().Get("Content-Type"))
	}

	// Standard browser Accept gets HTML + Link discovery headers
	reqHTML := httptest.NewRequest(http.MethodGet, "/", nil)
	reqHTML.Header.Set("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
	recHTML := httptest.NewRecorder()
	h.ServeHTTP(recHTML, reqHTML)
	if !strings.Contains(recHTML.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("expected text/html for browser Accept, got %q", recHTML.Header().Get("Content-Type"))
	}
	if link := recHTML.Header().Get("Link"); !strings.Contains(link, "</llms.txt>") || !strings.Contains(link, "</sitemap.xml>") {
		t.Fatalf("expected Link discovery header, got %q", link)
	}

	// Bilingual /es and ?lang=es server-side regional SEO meta stamping (Durango & Northern Mexico)
	for _, esPath := range []string{"/es", "/?lang=es"} {
		reqES := httptest.NewRequest(http.MethodGet, esPath, nil)
		recES := httptest.NewRecorder()
		h.ServeHTTP(recES, reqES)
		if recES.Code != http.StatusOK {
			t.Fatalf("%s: expected 200, got %d", esPath, recES.Code)
		}
		bodyES := recES.Body.String()
		for _, want := range []string{`lang="es-MX"`, `https://alacranium.com/es`, `Durango`, `Norte de Mexico`, `es_MX`} {
			if !strings.Contains(bodyES, want) {
				t.Fatalf("%s: expected Spanish regional SEO meta %q in %s", esPath, want, bodyES)
			}
		}
	}
}

func TestBotAndLLMCrawlerTelemetry(t *testing.T) {
	botLog := filepath.Join(t.TempDir(), "bot-crawls.jsonl")
	relayHit := make(chan string, 4)
	fakePulse := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)
		raw, _ := json.Marshal(payload)
		relayHit <- string(raw)
		w.WriteHeader(http.StatusOK)
	}))
	defer fakePulse.Close()

	h := server.NewHandler(server.Config{
		Version:           "bots-1",
		StaticFS:          testFS(),
		BotStoragePath:    botLog,
		UmamiBotWebsiteID: "bot-site-uuid",
		UmamiAPIEndpoint:  fakePulse.URL,
	})

	// 1. Anthropic ClaudeBot crawling /llms.txt
	reqClaude := httptest.NewRequest(http.MethodGet, "/llms.txt", nil)
	reqClaude.Header.Set("User-Agent", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)")
	reqClaude.Header.Set("CF-Connecting-IP", "198.51.100.42")
	recClaude := httptest.NewRecorder()
	h.ServeHTTP(recClaude, reqClaude)
	if recClaude.Code != http.StatusOK {
		t.Fatalf("expected 200 for ClaudeBot /llms.txt, got %d", recClaude.Code)
	}

	// 2. OpenAI OAI-SearchBot negotiating Markdown on /
	reqOAI := httptest.NewRequest(http.MethodGet, "/", nil)
	reqOAI.Header.Set("User-Agent", "OAI-SearchBot/1.0")
	reqOAI.Header.Set("Accept", "text/markdown")
	recOAI := httptest.NewRecorder()
	h.ServeHTTP(recOAI, reqOAI)
	if recOAI.Code != http.StatusOK {
		t.Fatalf("expected 200 for OAI-SearchBot /, got %d", recOAI.Code)
	}

	// 3. Normal human browser on / must NOT count as a bot
	reqHuman := httptest.NewRequest(http.MethodGet, "/", nil)
	reqHuman.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0")
	reqHuman.Header.Set("Accept", "text/html")
	h.ServeHTTP(httptest.NewRecorder(), reqHuman)

	// 4. Verify /health bot_metrics
	recHealth := httptest.NewRecorder()
	h.ServeHTTP(recHealth, httptest.NewRequest(http.MethodGet, "/health", nil))
	var health struct {
		BotMetrics struct {
			TotalCrawls        uint64            `json:"total_crawls"`
			LLMsTxtHits        uint64            `json:"llms_txt_hits"`
			MarkdownNegotiated uint64            `json:"markdown_negotiated"`
			StorageEnabled     bool              `json:"storage_enabled"`
			PulseRelayEnabled  bool              `json:"pulse_relay_enabled"`
			ByVendor           map[string]uint64 `json:"by_vendor"`
			ByBot              map[string]uint64 `json:"by_bot"`
		} `json:"bot_metrics"`
	}
	if err := json.Unmarshal(recHealth.Body.Bytes(), &health); err != nil {
		t.Fatalf("decode health: %v", err)
	}
	if health.BotMetrics.TotalCrawls != 2 ||
		health.BotMetrics.LLMsTxtHits != 1 ||
		health.BotMetrics.MarkdownNegotiated != 1 ||
		!health.BotMetrics.StorageEnabled ||
		!health.BotMetrics.PulseRelayEnabled ||
		health.BotMetrics.ByVendor["Anthropic"] != 1 ||
		health.BotMetrics.ByVendor["OpenAI"] != 1 ||
		health.BotMetrics.ByBot["ClaudeBot"] != 1 ||
		health.BotMetrics.ByBot["OAI-SearchBot"] != 1 {
		t.Fatalf("unexpected bot_metrics: %+v", health.BotMetrics)
	}

	// 5. Verify persistent JSONL file written
	saved, err := os.ReadFile(botLog)
	if err != nil {
		t.Fatalf("expected bot-crawls.jsonl written: %v", err)
	}
	if !strings.Contains(string(saved), `"bot":"ClaudeBot"`) || !strings.Contains(string(saved), `"bot":"OAI-SearchBot"`) {
		t.Fatalf("unexpected bot log contents: %s", string(saved))
	}

	// 6. Verify async Pulse Umami relay received events
	select {
	case msg := <-relayHit:
		if !strings.Contains(msg, `"name":"bot-crawl"`) || !strings.Contains(msg, `"bot-site-uuid"`) {
			t.Fatalf("unexpected pulse relay payload: %s", msg)
		}
	case <-time.After(2 * time.Second):
		t.Fatalf("expected async Umami bot relay call")
	}
}
