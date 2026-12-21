# Changelog

## [Unreleased]

### Fixed

- `sonic status` and the menu bar badge clear when you stop with `b` or `/`, and quitting one SONIC no longer wipes the status of another.

## [0.2.0] - 2026-12-19

### Added

- `sonic statusbar on|off` for an optional macOS menu bar badge showing what's playing with Play/Pause and Open in Browser.
- `sonic status [--json]` to check what's playing from any terminal or script.
- Liquid Glass branding and icon matching Hush.

## [0.1.1] - 2026-12-15

### Changed

- The installer checks playback tools and runs `sonic doctor` before reporting success.
- Search errors keep your query or link ready to retry.

### Fixed

- Switching sets while a track buffers no longer leaves the old loading screen over the picker.
- Unavailable tracks return you to the list. Only tracks that start playing go into recents.
- Removing a favorite updates the list immediately.
- SoundCloud results open the public track page when available.
- `sonic doctor` leaves your library alone and exits with an error if a required tool is missing.

[0.1.1]: https://github.com/sethmills21/SONIC/releases/tag/v0.1.1
