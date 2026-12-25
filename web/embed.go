package web

import "embed"

// Static embeds the entire compiled frontend (HTML, CSS, JS, and 4K WebP layers)
// directly into the Go single binary.
//
//go:embed all:static
var Static embed.FS
