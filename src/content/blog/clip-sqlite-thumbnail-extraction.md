---
title: "Extracting embedded SQLite thumbnails from .clip files in Oekakusa"
date: "2026-04-18"
summary: "How Oekakusa watches Clip Studio Paint saves in Rust/Tauri and pulls preview frames without launching the editor."
tags: ["Rust", "Tauri", "Reverse engineering", "SQLite"]
readTime: "5 min"
---

When building [Oekakusa](https://oekakusa.web.app/), the core constraint was simple: tracking illustration sessions should never slow down saving a large canvas in Clip Studio Paint.

Instead of asking artists to export PNG snapshots manually after every work session, Oekakusa watches target directories from a Rust Tauri background worker using the `notify` crate, debounces rapid write bursts, and reads the `.clip` binary directly.

## What sits inside a .clip container

A Clip Studio Paint `.clip` file is not a flat raster stream. Alongside custom chunk headers (`CSFCHUNK`), it embeds a standard SQLite 3 database header (`SQLite format 3\0`). Inside that embedded database, the `CanvasPreview` table stores the flattened preview PNG generated whenever the artist hits save.

```rust
const SQLITE_MAGIC: &[u8] = b"SQLite format 3\0";

pub fn locate_sqlite_offset(bytes: &[u8]) -> Option<usize> {
    bytes
        .windows(SQLITE_MAGIC.len())
        .position(|window| window == SQLITE_MAGIC)
}
```

By slicing the embedded database region into a temporary read-only handle and querying `CanvasPreview`, the app gets an accurate progress snapshot in milliseconds without decoding individual vector or raster layers.

## Tradeoffs worth noting

- **Debouncing save bursts:** Clip Studio Paint performs atomic write-and-rename cycles that fire multiple filesystem events per save. Path normalization plus a short debounce window prevents duplicate commit entries.
- **Format resilience:** Because `.clip` is a proprietary container, header offsets can shift across major versions. Scanning for the SQLite magic signature rather than hardcoding a byte offset keeps extraction resilient.
- **Cloud sync sizing:** Thumbnails are downscaled and compressed before uploading to Firebase Storage so a year of daily commits stays lightweight to load on the web dashboard.
