package server

import (
	"bytes"
	"encoding/json"
	"html"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

// Config configures the Alacranium landing page HTTP handler.
type Config struct {
	Version        string
	BaseURL        string
	UmamiWebsiteID string
	StaticFS       fs.FS
	StaticDir      string // Optional disk override for local hot-reload
	Logger         *slog.Logger
}

// ContactRequest represents an inquiry submitted via the native <dialog> form.
type ContactRequest struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Project string `json:"project"`
	Message string `json:"message"`
	Lang    string `json:"lang"`
}

// ContactResponse is returned by POST /api/contact.
type ContactResponse struct {
	OK      bool              `json:"ok"`
	Message string            `json:"message,omitempty"`
	Errors  map[string]string `json:"errors,omitempty"`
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

	fileServer := http.FileServer(http.FS(fileFS))
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"status":  "ok",
			"service": "alacranium-landing",
			"version": cfg.Version,
		})
	})

	mux.HandleFunc("POST /api/contact", func(w http.ResponseWriter, r *http.Request) {
		handleContact(w, r, cfg.Logger)
	})

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		cleanPath := path.Clean("/" + r.URL.Path)
		if cleanPath == "/" || cleanPath == "/index.html" {
			serveIndex(w, r, fileFS, cfg)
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

func serveIndex(w http.ResponseWriter, _ *http.Request, fileFS fs.FS, cfg Config) {
	raw, err := fs.ReadFile(fileFS, "index.html")
	if err != nil {
		http.Error(w, "index.html not found", http.StatusInternalServerError)
		return
	}

	version := html.EscapeString(cfg.Version)
	rendered := bytes.ReplaceAll(raw, []byte("__ASSET_VERSION__"), []byte(version))

	var telemetrySnippet []byte
	if id := strings.TrimSpace(cfg.UmamiWebsiteID); id != "" {
		safeID := html.EscapeString(id)
		telemetrySnippet = []byte(`<script async fetchpriority="low" src="https://pulse.alacranium.com/script.js" data-website-id="` + safeID + `" data-domains="alacranium.com,www.alacranium.com" data-errors="true"></script>`)
	}
	rendered = bytes.ReplaceAll(rendered, []byte("<!--__UMAMI_SCRIPT__-->"), telemetrySnippet)

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(rendered)
}

func handleContact(w http.ResponseWriter, r *http.Request, logger *slog.Logger) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")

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
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.TrimSpace(req.Email)
	req.Project = strings.TrimSpace(req.Project)
	req.Message = strings.TrimSpace(req.Message)

	isES := strings.EqualFold(req.Lang, "es")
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
		w.WriteHeader(http.StatusUnprocessableEntity)
		_ = json.NewEncoder(w).Encode(ContactResponse{
			OK:     false,
			Errors: errs,
		})
		return
	}

	logger.Info("contact_inquiry_received",
		"name", req.Name,
		"email", req.Email,
		"project", req.Project,
		"message_len", len(req.Message),
		"received_at", time.Now().UTC().Format(time.RFC3339),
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
