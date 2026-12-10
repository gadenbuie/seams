#!/usr/bin/env Rscript
# Render assets/og-image.png from og-image.html with paparazzi.
# Run from the repository root: Rscript scripts/og-image/render.R

library(paparazzi)

file_arg <- sub("^--file=", "", grep("^--file=", commandArgs(trailingOnly = FALSE), value = TRUE))
here <- dirname(normalizePath(file_arg, mustWork = TRUE))
out <- normalizePath(file.path(here, "..", "..", "assets", "og-image.png"), mustWork = FALSE)

page <- pz_open(
  file.path(here, "og-image.html"),
  wait = "load"
)

# Open Graph images are expected at exactly 1200x630, so size the device
# at one device pixel per CSS pixel instead of the default 2x.
pz_device(page, width = 1200, height = 630, scale = 1)

# Let the web fonts finish before the shot.
pz_wait_for_js(page, "document.fonts.status === 'loaded'", timeout = 10)
pz_wait_for_stable(page)

pz_screenshot(page, out)
pz_close(page)

cat("Wrote", out, "\n")
