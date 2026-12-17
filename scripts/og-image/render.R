#!/usr/bin/env Rscript
# Render assets/og-image.png from og-image.html with paparazzi.
# Run from the repository root: Rscript scripts/og-image/render.R

library(paparazzi)

file_arg <- sub("^--file=", "", grep("^--file=", commandArgs(trailingOnly = FALSE), value = TRUE))
here <- dirname(normalizePath(file_arg, mustWork = TRUE))
out <- normalizePath(file.path(here, "..", "..", "assets", "og-image.png"), mustWork = FALSE)

# The folder illustration lives outside this directory, which would be
# the server root if pz_open() received an HTML path instead of a URL.
html <- normalizePath(file.path(here, "og-image.html"), winslash = "/", mustWork = TRUE)
url <- paste0(if (startsWith(html, "/")) "file://" else "file:///", html)
page <- pz_open(url, wait = "load")

# Open Graph images are expected at exactly 1200x630, so size the device
# at one device pixel per CSS pixel instead of the default 2x.
pz_device(page, width = 1200, height = 630, scale = 1)

# Don't publish a half-empty card if the illustration failed to load.
pz_wait_for_js(page, "document.images[0].naturalWidth > 0 && document.fonts.status === 'loaded'", timeout = 10)
pz_wait_for_stable(page)

pz_screenshot(page, out)
pz_close(page)

cat("Wrote", out, "\n")
