package server_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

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

func TestHealthEndpoint(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:  "abc123",
		StaticFS: testFS(),
	})

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"abc123"`) {
		t.Fatalf("expected version in health body, got %s", rec.Body.String())
	}
}

func TestIndexCachingAndStamping(t *testing.T) {
	h := server.NewHandler(server.Config{
		Version:        "sha-42",
		UmamiWebsiteID: "site-uuid-123",
		StaticFS:       testFS(),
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
	if !strings.Contains(body, "/assets/styles.css?v=sha-42") {
		t.Fatalf("expected stamped asset version, got %s", body)
	}
	if !strings.Contains(body, `data-website-id="site-uuid-123"`) {
		t.Fatalf("expected Umami script injected, got %s", body)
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

func TestContactValidation(t *testing.T) {
	h := server.NewHandler(server.Config{StaticFS: testFS()})

	// Invalid payload
	badBody, _ := json.Marshal(server.ContactRequest{
		Name:    "A",
		Email:   "not-an-email",
		Message: "short",
		Lang:    "es",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(badBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 on invalid contact, got %d", rec.Code)
	}
	var resp server.ContactResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(resp.Errors) != 3 {
		t.Fatalf("expected 3 validation errors, got %v", resp.Errors)
	}

	// Valid payload
	goodBody, _ := json.Marshal(server.ContactRequest{
		Name:    "Azael",
		Email:   "team@alacranium.com",
		Project: "Designobo",
		Message: "We want to rebuild our public catalog with Go and Datastar.",
		Lang:    "en",
	})
	req2 := httptest.NewRequest(http.MethodPost, "/api/contact", bytes.NewReader(goodBody))
	req2.Header.Set("Content-Type", "application/json")
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, req2)

	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 on valid contact, got %d: %s", rec2.Code, rec2.Body.String())
	}
}
