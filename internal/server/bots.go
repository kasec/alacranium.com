package server

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type botSignature struct {
	needle string
	bot    string
	vendor string
	kind   string
}

// Ordered most-specific first so e.g. OAI-SearchBot / Claude-SearchBot / Applebot-Extended
// match before broader sibling prefixes.
var knownBotSignatures = []botSignature{
	// OpenAI
	{"oai-searchbot", "OAI-SearchBot", "OpenAI", "ai-search"},
	{"chatgpt-user", "ChatGPT-User", "OpenAI", "ai-user-fetch"},
	{"gptbot", "GPTBot", "OpenAI", "ai-training"},
	// Anthropic
	{"claude-searchbot", "Claude-SearchBot", "Anthropic", "ai-search"},
	{"claude-user", "Claude-User", "Anthropic", "ai-user-fetch"},
	{"claude-web", "Claude-Web", "Anthropic", "ai-search"},
	{"claudebot", "ClaudeBot", "Anthropic", "ai-training"},
	{"anthropic-ai", "anthropic-ai", "Anthropic", "ai-training"},
	// Perplexity
	{"perplexity-user", "Perplexity-User", "Perplexity", "ai-user-fetch"},
	{"perplexitybot", "PerplexityBot", "Perplexity", "ai-search"},
	// Google
	{"google-extended", "Google-Extended", "Google", "ai-training"},
	{"googleother", "GoogleOther", "Google", "search-engine"},
	{"googlebot", "Googlebot", "Google", "search-engine"},
	// Apple
	{"applebot-extended", "Applebot-Extended", "Apple", "ai-training"},
	{"applebot", "Applebot", "Apple", "search-engine"},
	// Microsoft / Bing
	{"bingbot", "Bingbot", "Microsoft", "search-engine"},
	// DuckDuckGo
	{"duckassistbot", "DuckAssistBot", "DuckDuckGo", "ai-search"},
	{"duckduckbot", "DuckDuckBot", "DuckDuckGo", "search-engine"},
	// Meta / Mistral / Cohere / You / Amazon / ByteDance / CommonCrawl
	{"meta-externalagent", "Meta-ExternalAgent", "Meta", "ai-training"},
	{"meta-externalfetcher", "Meta-ExternalFetcher", "Meta", "ai-user-fetch"},
	{"mistralai-user", "MistralAI-User", "Mistral", "ai-user-fetch"},
	{"cohere-ai", "cohere-ai", "Cohere", "ai-training"},
	{"youbot", "YouBot", "You.com", "ai-search"},
	{"amazonbot", "Amazonbot", "Amazon", "ai-search"},
	{"bytespider", "Bytespider", "ByteDance", "ai-training"},
	{"ccbot", "CCBot", "CommonCrawl", "ai-training"},
}

type botHit struct {
	ReceivedAt string `json:"received_at"`
	Bot        string `json:"bot"`
	Vendor     string `json:"vendor"`
	Kind       string `json:"kind"`
	Path       string `json:"path"`
	Format     string `json:"format"`
	UserAgent  string `json:"user_agent,omitempty"`
	ClientIP   string `json:"client_ip,omitempty"`
}

type botHitSummary struct {
	ReceivedAt string `json:"received_at"`
	Bot        string `json:"bot"`
	Vendor     string `json:"vendor"`
	Kind       string `json:"kind"`
	Path       string `json:"path"`
	Format     string `json:"format"`
}

type botTracker struct {
	mu                 sync.Mutex
	fileMu             sync.Mutex
	storagePath        string
	umamiBotWebsiteID  string
	umamiEndpoint      string
	logger             *slog.Logger
	sem                chan struct{}
	totalCrawls        uint64
	llmsTxtHits        uint64
	markdownNegotiated uint64
	byVendor           map[string]uint64
	byBot              map[string]uint64
	recent             []botHitSummary
}

func newBotTracker(cfg Config) *botTracker {
	endpoint := strings.TrimSpace(cfg.UmamiAPIEndpoint)
	if endpoint == "" {
		endpoint = "https://pulse.alacranium.com/api/send"
	}
	return &botTracker{
		storagePath:       strings.TrimSpace(cfg.BotStoragePath),
		umamiBotWebsiteID: strings.TrimSpace(cfg.UmamiBotWebsiteID),
		umamiEndpoint:     endpoint,
		logger:            cfg.Logger,
		sem:               make(chan struct{}, 8),
		byVendor:          make(map[string]uint64),
		byBot:             make(map[string]uint64),
		recent:            make([]botHitSummary, 0, 12),
	}
}

func classifyCrawler(ua, reqPath, format string) (bot, vendor, kind string, matched bool) {
	lowerUA := strings.ToLower(strings.TrimSpace(ua))
	for _, sig := range knownBotSignatures {
		if strings.Contains(lowerUA, sig.needle) {
			return sig.bot, sig.vendor, sig.kind, true
		}
	}

	// Track direct LLM/agent consumption of llms.txt / Markdown negotiation even when UA is custom or CLI
	isLLMsPath := reqPath == "/llms.txt" || reqPath == "/llms-full.txt" || reqPath == "/.well-known/llms.txt"
	if isLLMsPath || format == "markdown" {
		switch {
		case strings.Contains(lowerUA, "curl/"):
			return "curl", "Agent/CLI", "agent-fetch", true
		case strings.Contains(lowerUA, "python"):
			return "python-client", "Agent/CLI", "agent-fetch", true
		case strings.Contains(lowerUA, "node") || strings.Contains(lowerUA, "undici"):
			return "node-client", "Agent/CLI", "agent-fetch", true
		case strings.Contains(lowerUA, "go-http-client"):
			return "go-http-client", "Agent/CLI", "agent-fetch", true
		case strings.Contains(lowerUA, "mozilla/"):
			if isLLMsPath {
				return "Browser/Direct", "Direct", "llms-txt", true
			}
			return "Agent/Markdown", "Agent/CLI", "agent-markdown", true
		default:
			if format == "markdown" {
				return "Unknown-Agent", "Agent/CLI", "agent-markdown", true
			}
			return "Unknown-Agent", "Agent/CLI", "llms-txt", true
		}
	}

	return "", "", "", false
}

func (t *botTracker) observe(r *http.Request, reqPath, format string) {
	if r == nil || r.Method != http.MethodGet {
		return
	}
	ua := r.Header.Get("User-Agent")
	bot, vendor, kind, ok := classifyCrawler(ua, reqPath, format)
	if !ok {
		return
	}

	now := time.Now().UTC()
	ip := clientIP(r)
	isLLMsPath := reqPath == "/llms.txt" || reqPath == "/llms-full.txt" || reqPath == "/.well-known/llms.txt"

	t.mu.Lock()
	t.totalCrawls++
	if isLLMsPath {
		t.llmsTxtHits++
	}
	if format == "markdown" && (reqPath == "/" || reqPath == "/index.html") {
		t.markdownNegotiated++
	}
	t.byVendor[vendor]++
	t.byBot[bot]++
	summary := botHitSummary{
		ReceivedAt: now.Format(time.RFC3339),
		Bot:        bot,
		Vendor:     vendor,
		Kind:       kind,
		Path:       reqPath,
		Format:     format,
	}
	if len(t.recent) >= 12 {
		copy(t.recent, t.recent[1:])
		t.recent[len(t.recent)-1] = summary
	} else {
		t.recent = append(t.recent, summary)
	}
	t.mu.Unlock()

	t.logger.Info("bot_crawl_detected",
		"bot", bot,
		"vendor", vendor,
		"kind", kind,
		"path", reqPath,
		"format", format,
		"client_ip", ip,
	)

	if t.storagePath != "" {
		hit := botHit{
			ReceivedAt: summary.ReceivedAt,
			Bot:        bot,
			Vendor:     vendor,
			Kind:       kind,
			Path:       reqPath,
			Format:     format,
			UserAgent:  sanitizeSingleLine(ua),
			ClientIP:   ip,
		}
		if len(hit.UserAgent) > 240 {
			hit.UserAgent = hit.UserAgent[:240]
		}
		if err := t.appendHit(hit); err != nil {
			t.logger.Warn("bot_storage_write_failed", "err", err)
		}
	}

	if t.umamiBotWebsiteID != "" {
		select {
		case t.sem <- struct{}{}:
			go func() {
				defer func() { <-t.sem }()
				t.forwardToUmami(summary)
			}()
		default:
			// Shed load under extreme crawler bursts so latency stays flat
		}
	}
}

func (t *botTracker) appendHit(hit botHit) error {
	t.fileMu.Lock()
	defer t.fileMu.Unlock()

	if err := os.MkdirAll(filepath.Dir(t.storagePath), 0o750); err != nil {
		return err
	}
	line, err := json.Marshal(hit)
	if err != nil {
		return err
	}
	line = append(line, '\n')

	f, err := os.OpenFile(t.storagePath, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()

	_, err = f.Write(line)
	return err
}

func (t *botTracker) forwardToUmami(hit botHitSummary) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	payload := map[string]any{
		"type": "event",
		"payload": map[string]any{
			"website":  t.umamiBotWebsiteID,
			"hostname": "alacranium.com",
			"language": "en-US",
			"screen":   "1280x720",
			"url":      hit.Path,
			"title":    "Alacranium Bot Crawl",
			"name":     "bot-crawl",
			"data": map[string]string{
				"bot":    hit.Bot,
				"vendor": hit.Vendor,
				"kind":   hit.Kind,
				"path":   hit.Path,
				"format": hit.Format,
			},
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, t.umamiEndpoint, bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	// Standard non-bot User-Agent so Umami's isbot filter records the server-side bot-crawl event.
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; AlacraniumTelemetryRelay/1.0)")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.logger.Warn("bot_umami_forward_failed", "err", err)
		return
	}
	_ = resp.Body.Close()
}

func (t *botTracker) snapshot() map[string]any {
	t.mu.Lock()
	defer t.mu.Unlock()

	byVendor := make(map[string]uint64, len(t.byVendor))
	for k, v := range t.byVendor {
		byVendor[k] = v
	}
	byBot := make(map[string]uint64, len(t.byBot))
	for k, v := range t.byBot {
		byBot[k] = v
	}
	recent := make([]botHitSummary, len(t.recent))
	copy(recent, t.recent)

	return map[string]any{
		"total_crawls":        t.totalCrawls,
		"llms_txt_hits":       t.llmsTxtHits,
		"markdown_negotiated": t.markdownNegotiated,
		"storage_enabled":     t.storagePath != "",
		"pulse_relay_enabled": t.umamiBotWebsiteID != "",
		"by_vendor":           byVendor,
		"by_bot":              byBot,
		"recent":              recent,
	}
}
