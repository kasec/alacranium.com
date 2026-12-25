package server

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"html"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Config configures the Alacranium landing page HTTP handler.
type Config struct {
	Version              string
	BaseURL              string
	UmamiWebsiteID       string
	UmamiBotWebsiteID    string // Optional separate Umami Website ID for server-side AI/LLM bot-crawl events
	UmamiAPIEndpoint     string // Optional override for testing Umami relay (default https://pulse.alacranium.com/api/send)
	UmamiRecorderEnabled bool   // Enables Umami /recorder.js for session replays & heatmaps (server-controlled in Pulse UI)
	StaticFS             fs.FS
	StaticDir            string // Optional disk override for local hot-reload
	ContactSecret        string // HMAC secret for anti-bot form tokens (ephemeral random if empty)
	ContactStoragePath   string // Optional JSONL path for persisted inquiries (e.g. /data/inquiries.jsonl)
	BotStoragePath       string // Optional JSONL path for AI/search crawler audit logs (e.g. /data/bot-crawls.jsonl)
	ContactWebhookURL    string // Optional webhook URL for real-time inquiry alerts
	MinFormDwell         time.Duration
	DisableMinDwell      bool // Test helper to bypass dwell delay in fast unit tests
	RateLimitMax         int  // Max POST /api/contact per IP per window (default 5)
	RateLimitWindow      time.Duration
	Logger               *slog.Logger
}

type contactMetrics struct {
	tokensIssued     atomic.Uint64
	submissionsOK    atomic.Uint64
	validationErrors atomic.Uint64
	honeypotBlocked  atomic.Uint64
	rateLimited      atomic.Uint64
	tokenRejected    atomic.Uint64
	originBlocked    atomic.Uint64
}

func (m *contactMetrics) snapshot() map[string]uint64 {
	return map[string]uint64{
		"tokens_issued":     m.tokensIssued.Load(),
		"submissions_ok":    m.submissionsOK.Load(),
		"validation_errors": m.validationErrors.Load(),
		"honeypot_blocked":  m.honeypotBlocked.Load(),
		"rate_limited":      m.rateLimited.Load(),
		"token_rejected":    m.tokenRejected.Load(),
		"origin_blocked":    m.originBlocked.Load(),
	}
}

// ContactRequest represents an inquiry submitted via the native <dialog> form.
type ContactRequest struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Project string `json:"project"`
	Message string `json:"message"`
	Lang    string `json:"lang"`
	Website string `json:"website"` // Honeypot field — must stay empty
	Token   string `json:"token"`   // Server-signed one-time dwell token from GET /api/contact/token
}

// ContactResponse is returned by POST /api/contact.
type ContactResponse struct {
	OK      bool              `json:"ok"`
	Message string            `json:"message,omitempty"`
	Errors  map[string]string `json:"errors,omitempty"`
}

type storedInquiry struct {
	ReceivedAt string `json:"received_at"`
	Name       string `json:"name"`
	Email      string `json:"email"`
	Project    string `json:"project"`
	Message    string `json:"message"`
	Lang       string `json:"lang"`
	ClientIP   string `json:"client_ip"`
}

type contactGuard struct {
	mu           sync.Mutex
	secret       []byte
	minDwell     time.Duration
	maxAge       time.Duration
	rateMax      int
	rateWindow   time.Duration
	tokenMax     int
	usedNonces   map[string]time.Time
	postHits     map[string][]time.Time
	tokenHits    map[string][]time.Time
	globalHits   []time.Time
	allowedHosts map[string]bool
	fileMu       sync.Mutex
}

func newContactGuard(cfg Config) *contactGuard {
	secret := []byte(strings.TrimSpace(cfg.ContactSecret))
	if len(secret) < 16 {
		buf := make([]byte, 32)
		_, _ = rand.Read(buf)
		secret = buf
	}

	minDwell := cfg.MinFormDwell
	if !cfg.DisableMinDwell && minDwell == 0 {
		minDwell = 2 * time.Second
	}
	rateMax := cfg.RateLimitMax
	if rateMax <= 0 {
		rateMax = 5
	}
	rateWindow := cfg.RateLimitWindow
	if rateWindow <= 0 {
		rateWindow = 15 * time.Minute
	}

	allowed := map[string]bool{
		"alacranium.com":     true,
		"www.alacranium.com": true,
		"localhost":          true,
		"127.0.0.1":          true,
	}
	if cfg.BaseURL != "" {
		host := strings.TrimPrefix(strings.TrimPrefix(cfg.BaseURL, "https://"), "http://")
		if idx := strings.IndexByte(host, '/'); idx >= 0 {
			host = host[:idx]
		}
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host != "" {
			allowed[strings.ToLower(host)] = true
		}
	}

	return &contactGuard{
		secret:       secret,
		minDwell:     minDwell,
		maxAge:       2 * time.Hour,
		rateMax:      rateMax,
		rateWindow:   rateWindow,
		tokenMax:     30,
		usedNonces:   make(map[string]time.Time),
		postHits:     make(map[string][]time.Time),
		tokenHits:    make(map[string][]time.Time),
		allowedHosts: allowed,
	}
}

func (g *contactGuard) issueToken(now time.Time) string {
	nonceBytes := make([]byte, 12)
	_, _ = rand.Read(nonceBytes)
	ts := strconv.FormatInt(now.Unix(), 10)
	nonce := hex.EncodeToString(nonceBytes)
	payload := ts + "." + nonce
	sig := g.sign(payload)
	return payload + "." + sig
}

func (g *contactGuard) verifyAndConsumeToken(token string, now time.Time) (ok bool, reason string) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return false, "malformed"
	}
	tsStr, nonce, sigHex := parts[0], parts[1], parts[2]
	if len(nonce) < 12 || len(sigHex) != 64 {
		return false, "malformed"
	}
	expected := g.sign(tsStr + "." + nonce)
	if !hmac.Equal([]byte(sigHex), []byte(expected)) {
		return false, "invalid_signature"
	}

	issuedSec, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil {
		return false, "bad_timestamp"
	}
	age := now.Sub(time.Unix(issuedSec, 0))
	if age < g.minDwell {
		return false, "too_fast"
	}
	if age > g.maxAge {
		return false, "expired"
	}

	g.mu.Lock()
	defer g.mu.Unlock()

	// Prune expired nonces opportunistically
	if len(g.usedNonces) > 512 {
		cutoff := now.Add(-g.maxAge)
		for k, exp := range g.usedNonces {
			if exp.Before(cutoff) {
				delete(g.usedNonces, k)
			}
		}
	}
	if _, replayed := g.usedNonces[nonce]; replayed {
		return false, "replayed"
	}
	g.usedNonces[nonce] = now
	return true, ""
}

func (g *contactGuard) sign(payload string) string {
	mac := hmac.New(sha256.New, g.secret)
	mac.Write([]byte(payload))
	return hex.EncodeToString(mac.Sum(nil))
}

func (g *contactGuard) allowPost(ip string, now time.Time) (allowed bool, retryAfterSec int) {
	g.mu.Lock()
	defer g.mu.Unlock()

	cutoff := now.Add(-g.rateWindow)

	// Global burst protection (60 inquiries / 15m across all IPs)
	g.globalHits = pruneTimes(g.globalHits, cutoff)
	if len(g.globalHits) >= 60 {
		wait := int(g.globalHits[0].Add(g.rateWindow).Sub(now).Seconds()) + 1
		return false, max(wait, 30)
	}

	// Per-IP sliding window
	hits := pruneTimes(g.postHits[ip], cutoff)
	if len(hits) >= g.rateMax {
		g.postHits[ip] = hits
		wait := int(hits[0].Add(g.rateWindow).Sub(now).Seconds()) + 1
		return false, max(wait, 10)
	}
	g.postHits[ip] = append(hits, now)
	g.globalHits = append(g.globalHits, now)
	return true, 0
}

func (g *contactGuard) allowToken(ip string, now time.Time) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	cutoff := now.Add(-g.rateWindow)
	hits := pruneTimes(g.tokenHits[ip], cutoff)
	if len(hits) >= g.tokenMax {
		g.tokenHits[ip] = hits
		return false
	}
	g.tokenHits[ip] = append(hits, now)
	return true
}

func (g *contactGuard) isSameOrigin(r *http.Request) bool {
	if sfs := strings.ToLower(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site"))); sfs != "" {
		if sfs != "same-origin" && sfs != "same-site" && sfs != "none" {
			return false
		}
	}
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return true
	}
	host := strings.TrimPrefix(strings.TrimPrefix(origin, "https://"), "http://")
	if idx := strings.IndexByte(host, '/'); idx >= 0 {
		host = host[:idx]
	}
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.ToLower(host)
	if g.allowedHosts[host] {
		return true
	}
	reqHost := r.Host
	if h, _, err := net.SplitHostPort(reqHost); err == nil {
		reqHost = h
	}
	return host != "" && host == strings.ToLower(reqHost)
}

func pruneTimes(list []time.Time, cutoff time.Time) []time.Time {
	keep := list[:0]
	for _, t := range list {
		if t.After(cutoff) {
			keep = append(keep, t)
		}
	}
	return keep
}

func clientIP(r *http.Request) string {
	// Trust Cloudflare's edge-validated header first; never trust raw X-Forwarded-For.
	if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" {
		if ip := net.ParseIP(cf); ip != nil {
			return ip.String()
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

// NewHandler constructs the HTTP handler for the Alacranium landing page.
func NewHandler(cfg Config) http.Handler {
	if cfg.Version == "" {
		cfg.Version = "dev"
	}
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}

	var fileFS fs.FS
	if cfg.StaticDir != "" {
		fileFS = os.DirFS(cfg.StaticDir)
	} else {
		sub, err := fs.Sub(cfg.StaticFS, "static")
		if err != nil {
			panic("alacranium-landing: embedded static fs missing: " + err.Error())
		}
		fileFS = sub
	}

	startedAt := time.Now().UTC()
	metrics := &contactMetrics{}
	bots := newBotTracker(cfg)
	guard := newContactGuard(cfg)
	fileServer := http.FileServer(http.FS(fileFS))
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		telemetryEnabled := strings.TrimSpace(cfg.UmamiWebsiteID) != ""
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":            "ok",
			"service":           "alacranium-landing",
			"version":           cfg.Version,
			"started_at":        startedAt.Format(time.RFC3339),
			"uptime_sec":        int64(time.Since(startedAt).Seconds()),
			"telemetry_enabled": telemetryEnabled,
			"telemetry": map[string]any{
				"enabled":     telemetryEnabled,
				"provider":    "pulse.alacranium.com",
				"performance": telemetryEnabled,
				"errors":      telemetryEnabled,
				"recorder":    telemetryEnabled && cfg.UmamiRecorderEnabled,
			},
			"storage_enabled": strings.TrimSpace(cfg.ContactStoragePath) != "",
			"webhook_enabled": strings.TrimSpace(cfg.ContactWebhookURL) != "",
			"contact_metrics": metrics.snapshot(),
			"bot_metrics":     bots.snapshot(),
		})
	})

	mux.HandleFunc("GET /api/contact/token", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")

		if !guard.isSameOrigin(r) {
			metrics.originBlocked.Add(1)
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "forbidden_origin"})
			return
		}
		ip := clientIP(r)
		if !guard.allowToken(ip, time.Now().UTC()) {
			metrics.rateLimited.Add(1)
			w.Header().Set("Retry-After", "60")
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "rate_limited"})
			return
		}

		tok := guard.issueToken(time.Now().UTC())
		metrics.tokensIssued.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]string{"token": tok})
	})

	mux.HandleFunc("POST /api/contact", func(w http.ResponseWriter, r *http.Request) {
		handleContact(w, r, cfg, guard, metrics)
	})

	mux.HandleFunc("GET /llms.txt", func(w http.ResponseWriter, r *http.Request) {
		bots.observe(r, "/llms.txt", "markdown")
		serveStaticDoc(w, fileFS, "llms.txt", "text/markdown; charset=utf-8")
	})
	mux.HandleFunc("GET /.well-known/llms.txt", func(w http.ResponseWriter, r *http.Request) {
		bots.observe(r, "/.well-known/llms.txt", "markdown")
		serveStaticDoc(w, fileFS, "llms.txt", "text/markdown; charset=utf-8")
	})
	mux.HandleFunc("GET /llms-full.txt", func(w http.ResponseWriter, r *http.Request) {
		bots.observe(r, "/llms-full.txt", "markdown")
		serveStaticDoc(w, fileFS, "llms-full.txt", "text/markdown; charset=utf-8")
	})
	mux.HandleFunc("GET /robots.txt", func(w http.ResponseWriter, r *http.Request) {
		bots.observe(r, "/robots.txt", "text")
		serveStaticDoc(w, fileFS, "robots.txt", "text/plain; charset=utf-8")
	})
	mux.HandleFunc("GET /sitemap.xml", func(w http.ResponseWriter, r *http.Request) {
		bots.observe(r, "/sitemap.xml", "xml")
		serveStaticDoc(w, fileFS, "sitemap.xml", "application/xml; charset=utf-8")
	})
	mux.HandleFunc("GET /site.webmanifest", func(w http.ResponseWriter, _ *http.Request) {
		serveStaticDoc(w, fileFS, "site.webmanifest", "application/manifest+json; charset=utf-8")
	})

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		cleanPath := path.Clean("/" + r.URL.Path)
		if cleanPath == "/" || cleanPath == "/index.html" || cleanPath == "/es" {
			// Markdown for Agents: serve llms.txt directly when an AI agent requests text/markdown or ?format=md
			if strings.EqualFold(r.URL.Query().Get("format"), "md") || prefersMarkdown(r.Header.Get("Accept")) {
				bots.observe(r, cleanPath, "markdown")
				w.Header().Add("Vary", "Accept")
				serveStaticDoc(w, fileFS, "llms.txt", "text/markdown; charset=utf-8")
				return
			}
			bots.observe(r, cleanPath, "html")
			serveIndex(w, r, fileFS, cfg, cleanPath == "/es")
			return
		}

		trimmed := strings.TrimPrefix(cleanPath, "/")
		info, err := fs.Stat(fileFS, trimmed)
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}

		// Long-term immutable cache for versioned CSS/JS and immutable 4K layer assets.
		if r.URL.Query().Get("v") != "" || strings.HasPrefix(cleanPath, "/assets/layers/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=3600")
		}

		fileServer.ServeHTTP(w, r)
	})

	return securityHeaders(mux)
}

func serveStaticDoc(w http.ResponseWriter, fileFS fs.FS, name, contentType string) {
	raw, err := fs.ReadFile(fileFS, name)
	if err != nil {
		http.NotFound(w, nil)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(raw)
}

// prefersMarkdown returns true when an AI agent or HTTP client explicitly requests text/markdown
// with priority over text/html (or without requesting text/html).
func prefersMarkdown(accept string) bool {
	if accept == "" || !strings.Contains(strings.ToLower(accept), "text/markdown") {
		return false
	}
	mdQ, htmlQ := -1.0, -1.0
	for _, part := range strings.Split(accept, ",") {
		part = strings.TrimSpace(strings.ToLower(part))
		if part == "" {
			continue
		}
		media := part
		q := 1.0
		if semi := strings.IndexByte(part, ';'); semi >= 0 {
			media = strings.TrimSpace(part[:semi])
			for _, param := range strings.Split(part[semi+1:], ";") {
				param = strings.TrimSpace(param)
				if strings.HasPrefix(param, "q=") {
					if parsed, err := strconv.ParseFloat(strings.TrimPrefix(param, "q="), 64); err == nil {
						q = parsed
					}
				}
			}
		}
		switch media {
		case "text/markdown":
			if q > mdQ {
				mdQ = q
			}
		case "text/html":
			if q > htmlQ {
				htmlQ = q
			}
		}
	}
	return mdQ > 0 && mdQ >= htmlQ
}

func serveIndex(w http.ResponseWriter, r *http.Request, fileFS fs.FS, cfg Config, forceES bool) {
	raw, err := fs.ReadFile(fileFS, "index.html")
	if err != nil {
		http.Error(w, "index.html not found", http.StatusInternalServerError)
		return
	}

	version := html.EscapeString(cfg.Version)
	isES := forceES || strings.EqualFold(r.URL.Query().Get("lang"), "es")

	htmlLang := "en"
	canonicalURL := "https://alacranium.com/"
	metaTitle := "Alacranium - Software Engineering Studio in Durango, Mexico &amp; Live Systems"
	metaDesc := "Software engineering studio based in Durango, Mexico serving Northern Mexico and global teams. Self-hosted Go and Effect TS apps, real-time MCP AI tools, and WCAG 2.1 AA web re-architectures."
	ogLocale := "en_US"
	ogLocaleAlt := "es_MX"
	if isES {
		htmlLang = "es-MX"
		canonicalURL = "https://alacranium.com/es"
		metaTitle = "Alacranium - Estudio de Ingenieria de Software en Durango y Norte de Mexico"
		metaDesc = "Estudio de ingenieria de software en Durango, Mexico. Desarrollamos apps web rapidas en Go y Effect TS, herramientas MCP para agentes de IA, punto de venta, apps ganaderas SINIIGA y re-arquitecturas web para el Norte de Mexico y clientes remotos."
		ogLocale = "es_MX"
		ogLocaleAlt = "en_US"
	}

	rendered := bytes.ReplaceAll(raw, []byte("__ASSET_VERSION__"), []byte(version))
	rendered = bytes.ReplaceAll(rendered, []byte("__HTML_LANG__"), []byte(htmlLang))
	rendered = bytes.ReplaceAll(rendered, []byte("__CANONICAL_URL__"), []byte(canonicalURL))
	rendered = bytes.ReplaceAll(rendered, []byte("__META_TITLE__"), []byte(metaTitle))
	rendered = bytes.ReplaceAll(rendered, []byte("__META_DESCRIPTION__"), []byte(metaDesc))
	rendered = bytes.ReplaceAll(rendered, []byte("__OG_LOCALE__"), []byte(ogLocale))
	rendered = bytes.ReplaceAll(rendered, []byte("__OG_LOCALE_ALT__"), []byte(ogLocaleAlt))

	var telemetrySnippet []byte
	if id := strings.TrimSpace(cfg.UmamiWebsiteID); id != "" {
		safeID := html.EscapeString(id)
		snippet := `<script async fetchpriority="low" src="https://pulse.alacranium.com/script.js" data-website-id="` + safeID + `" data-domains="alacranium.com,www.alacranium.com" data-performance="true" data-errors="true" data-release="` + version + `" data-environment="production" data-tag="alacranium-landing" data-do-not-track="true"></script>`
		if cfg.UmamiRecorderEnabled {
			snippet += "\n  " + `<script async fetchpriority="low" src="https://pulse.alacranium.com/recorder.js" data-website-id="` + safeID + `"></script>`
		}
		telemetrySnippet = []byte(snippet)
	}
	rendered = bytes.ReplaceAll(rendered, []byte("<!--__UMAMI_SCRIPT__-->"), telemetrySnippet)

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Add("Vary", "Accept")
	w.Header().Set("Link", `</llms.txt>; rel="alternate"; type="text/markdown"; title="LLM Summary", </llms-full.txt>; rel="alternate"; type="text/markdown"; title="Full Knowledge Base", </sitemap.xml>; rel="sitemap"; type="application/xml"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(rendered)
}

func handleContact(w http.ResponseWriter, r *http.Request, cfg Config, guard *contactGuard, metrics *contactMetrics) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")

	if !guard.isSameOrigin(r) {
		metrics.originBlocked.Add(1)
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(ContactResponse{
			OK:      false,
			Message: "Cross-origin submissions are not permitted.",
		})
		return
	}

	now := time.Now().UTC()
	ip := clientIP(r)

	var req ContactRequest
	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "application/json") {
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(ContactResponse{
				OK:      false,
				Message: "Invalid request payload.",
			})
			return
		}
	} else {
		if err := r.ParseForm(); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(ContactResponse{
				OK:      false,
				Message: "Invalid form payload.",
			})
			return
		}
		req.Name = r.FormValue("name")
		req.Email = r.FormValue("email")
		req.Project = r.FormValue("project")
		req.Message = r.FormValue("message")
		req.Lang = r.FormValue("lang")
		req.Website = r.FormValue("website")
		req.Token = r.FormValue("token")
	}

	isES := strings.EqualFold(req.Lang, "es")

	// 1. Sliding-window rate limit (per IP + global burst)
	if ok, retryAfter := guard.allowPost(ip, now); !ok {
		metrics.rateLimited.Add(1)
		w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
		w.WriteHeader(http.StatusTooManyRequests)
		msg := "Too many messages sent recently. Please wait a few minutes and try again."
		if isES {
			msg = "Se enviaron demasiados mensajes recientemente. Espera unos minutos e intenta de nuevo."
		}
		_ = json.NewEncoder(w).Encode(ContactResponse{OK: false, Message: msg})
		return
	}

	// 2. Honeypot trap: silently accept so automated bots do not adapt
	if strings.TrimSpace(req.Website) != "" {
		metrics.honeypotBlocked.Add(1)
		cfg.Logger.Warn("contact_honeypot_triggered", "client_ip", ip)
		msg := "Received. The Alacranium team will reply to your email shortly."
		if isES {
			msg = "Recibido. El equipo de Alacranium respondera a tu correo pronto."
		}
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(ContactResponse{OK: true, Message: msg})
		return
	}

	// 3. Server-signed one-time dwell token verification (anti-bot + anti-replay)
	if ok, reason := guard.verifyAndConsumeToken(strings.TrimSpace(req.Token), now); !ok {
		metrics.tokenRejected.Add(1)
		cfg.Logger.Warn("contact_token_rejected", "reason", reason, "client_ip", ip)
		w.WriteHeader(http.StatusBadRequest)
		msg := "Please wait a moment and try submitting again."
		if isES {
			msg = "Espera un momento e intenta enviar el formulario nuevamente."
		}
		_ = json.NewEncoder(w).Encode(ContactResponse{OK: false, Message: msg})
		return
	}

	req.Name = sanitizeSingleLine(req.Name)
	req.Email = sanitizeSingleLine(req.Email)
	req.Project = sanitizeSingleLine(req.Project)
	if len(req.Project) > 64 {
		req.Project = req.Project[:64]
	}
	req.Message = sanitizeMultiline(req.Message)

	errs := map[string]string{}
	if len(req.Name) < 2 || len(req.Name) > 120 {
		if isES {
			errs["name"] = "Ingresa tu nombre (entre 2 y 120 caracteres)."
		} else {
			errs["name"] = "Enter your name (between 2 and 120 characters)."
		}
	}
	if !isValidEmail(req.Email) {
		if isES {
			errs["email"] = "Ingresa un correo electronico valido."
		} else {
			errs["email"] = "Enter a valid email address."
		}
	}
	if len(req.Message) < 10 || len(req.Message) > 2000 {
		if isES {
			errs["message"] = "Cuentanos brevemente sobre tu proyecto (minimo 10 caracteres)."
		} else {
			errs["message"] = "Share a short note about your project (at least 10 characters)."
		}
	}

	if len(errs) > 0 {
		metrics.validationErrors.Add(1)
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(ContactResponse{
			OK:     false,
			Errors: errs,
		})
		return
	}

	record := storedInquiry{
		ReceivedAt: now.Format(time.RFC3339),
		Name:       req.Name,
		Email:      req.Email,
		Project:    req.Project,
		Message:    req.Message,
		Lang:       req.Lang,
		ClientIP:   ip,
	}

	if storagePath := strings.TrimSpace(cfg.ContactStoragePath); storagePath != "" {
		if err := appendInquiry(guard, storagePath, record); err != nil {
			cfg.Logger.Error("contact_storage_write_failed", "err", err)
		}
	}

	if webhookURL := strings.TrimSpace(cfg.ContactWebhookURL); webhookURL != "" {
		go dispatchWebhook(webhookURL, record, cfg.Logger)
	}

	metrics.submissionsOK.Add(1)

	cfg.Logger.Info("contact_inquiry_received",
		"name", req.Name,
		"email", req.Email,
		"project", req.Project,
		"message_len", len(req.Message),
		"client_ip", ip,
		"received_at", record.ReceivedAt,
	)

	msg := "Received. The Alacranium team will reply to your email shortly."
	if isES {
		msg = "Recibido. El equipo de Alacranium respondera a tu correo pronto."
	}

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(ContactResponse{
		OK:      true,
		Message: msg,
	})
}

func appendInquiry(guard *contactGuard, targetPath string, rec storedInquiry) error {
	guard.fileMu.Lock()
	defer guard.fileMu.Unlock()

	if err := os.MkdirAll(filepath.Dir(targetPath), 0o750); err != nil {
		return err
	}
	line, err := json.Marshal(rec)
	if err != nil {
		return err
	}
	line = append(line, '\n')

	f, err := os.OpenFile(targetPath, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()

	if _, err := f.Write(line); err != nil {
		return err
	}
	return f.Sync()
}

func dispatchWebhook(webhookURL string, rec storedInquiry, logger *slog.Logger) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Payload compatible with Discord/Slack ("content"/"text") and generic JSON webhooks
	summary := "New Alacranium inquiry from " + rec.Name + " (" + rec.Email + ") [" + rec.Project + "]:\n" + rec.Message
	body, err := json.Marshal(map[string]any{
		"content": summary,
		"text":    summary,
		"inquiry": rec,
	})
	if err != nil {
		return
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, webhookURL, bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		logger.Warn("contact_webhook_failed", "err", err)
		return
	}
	_ = resp.Body.Close()
}

func sanitizeSingleLine(s string) string {
	s = strings.TrimSpace(s)
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r < 0x20 || r == 0x7f {
			b.WriteByte(' ')
		} else {
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}

func sanitizeMultiline(s string) string {
	s = strings.TrimSpace(s)
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r == '\n' || r == '\t' || (r >= 0x20 && r != 0x7f) {
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}

func isValidEmail(email string) bool {
	if len(email) < 5 || len(email) > 254 || strings.ContainsAny(email, " \t\r\n") {
		return false
	}
	at := strings.IndexByte(email, '@')
	if at <= 0 || at != strings.LastIndexByte(email, '@') {
		return false
	}
	domain := email[at+1:]
	dot := strings.LastIndexByte(domain, '.')
	return dot > 0 && dot < len(domain)-1
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		next.ServeHTTP(w, r)
	})
}
