package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/kasec/alacranium.com/internal/server"
	"github.com/kasec/alacranium.com/web"
)

var version = "dev"

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	recorderEnv := os.Getenv("UMAMI_RECORDER_ENABLED")
	recorderEnabled := recorderEnv == "" || recorderEnv == "true" || recorderEnv == "1"

	handler := server.NewHandler(server.Config{
		Version:              version,
		BaseURL:              os.Getenv("ALACRANIUM_BASE_URL"),
		UmamiWebsiteID:       os.Getenv("UMAMI_WEBSITE_ID"),
		UmamiBotWebsiteID:    os.Getenv("UMAMI_BOT_WEBSITE_ID"),
		UmamiRecorderEnabled: recorderEnabled,
		StaticFS:             web.Static,
		StaticDir:            os.Getenv("ALACRANIUM_STATIC_DIR"),
		ContactSecret:        os.Getenv("CONTACT_SIGNING_SECRET"),
		ContactStoragePath:   os.Getenv("CONTACT_STORAGE_PATH"),
		BotStoragePath:       os.Getenv("BOT_STORAGE_PATH"),
		ContactWebhookURL:    os.Getenv("CONTACT_WEBHOOK_URL"),
		Logger:               logger,
	})

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		logger.Info("alacranium-landing listening", "addr", srv.Addr, "version", version)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down gracefully")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown error", "err", err)
	}
}
