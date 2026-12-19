<p align="center">
  <img src="./assets/social-preview.png" width="760" alt="SONIC">
</p>

<p align="center"><strong>Pick a vibe and play a full set without leaving your terminal.</strong></p>

<p align="center">
  <img src="./assets/demo.gif" width="800" alt="Choosing synthwave, saving a mix and switching from bars to a tape deck and a wave">
</p>

## Quick start

On macOS or Linux, start with **Node.js 22+**, npm and Git. The installer uses Homebrew or apt to install missing copies of yt-dlp and mpv.

```sh
curl -fsSL https://raw.githubusercontent.com/sethmills21/SONIC/main/install.sh | bash
```

Run `sonic`. Type a mood, artist or song, then press **Enter** to search. Press **Enter** again to play the first result. For presets, press **Tab** twice and pick a number.

If your shell can’t find `sonic`, run `export PATH="$HOME/.local/bin:$PATH"` and add it to your shell profile.

<details>
<summary>Prefer npm?</summary>

Install yt-dlp and mpv first (`brew install yt-dlp mpv` on macOS or `sudo apt install yt-dlp mpv` on Debian and Ubuntu).

```sh
npm install -g github:sethmills21/SONIC
sonic doctor
```

</details>

## Find a set

```sh
sonic "lofi"
sonic "rainy tokyo night drive"
sonic --soundcloud "liquid dnb"
sonic --mixcloud "detroit techno"
sonic --spotify "daft punk"
```

YouTube is the default. For three or more words, Sonic looks for longer mixes on YouTube and SoundCloud and puts live streams and sets of at least 20 minutes first. You can also paste a link into Sonic or pass it in quotes. Playlists load up to 100 tracks.

## Keys

**Ctrl-C** quits anywhere. In the text box, **↑ ↓** cycle examples and **Esc** clears the line. **Tab** moves through favorites, vibes and sessions.

| On a list | |
| --- | --- |
| ↑ ↓ or `j` `k` | Move |
| Enter | Choose a preset or play a track |
| `f` | Save or remove a track. On presets, open favorites |
| `m` | Switch sources |
| `r` | Open recents from vibes or sessions |
| `/` | Describe a new vibe |

| While playing | |
| --- | --- |
| Space | Pause or resume |
| `n` `p` | Next or previous track |
| `[` `]` | Seek back or forward 10 seconds |
| `-` `+` | Adjust volume |
| `f` | Save or remove a favorite |
| `v` | Cycle bars, tape, wave, rain and flame |
| `t` `T` · `d` | Cycle six themes · toggle light and dark |
| `o` | Open the track in your browser |
| `b` · `/` · `q` | Back to picker · new search · quit |

## Status bar (optional, macOS)

SONIC is a pure terminal app by default. If you also want a live now-playing badge in the macOS menu bar with Play/Pause and Open in Browser:

```sh
sonic statusbar on       # Show the macOS menu bar badge
sonic statusbar off      # Back to CLI-only
sonic status             # Print what's playing from any terminal (--json supported)
```

## Spotify

Run `sonic connect` with Spotify open on a phone, computer or web player. Sonic uses [spogo](https://github.com/steipete/spogo) as a remote. Audio plays in Spotify. Presets and longer searches find playlists. Short searches find tracks.

spogo imports your browser’s Spotify session cookies and stores them locally. It uses unofficial web player endpoints and needs no developer account. Remote control generally requires Premium. On macOS, spogo can also control the open desktop app directly.

## If a track won’t play

Pick another result or press **Enter** to retry. Run `sonic doctor` to check your setup. If YouTube search works but playback fails, update yt-dlp (`brew upgrade yt-dlp` on macOS). Favorites, recents and settings live in `~/.config/sonic/store.json`.

---

<p align="center">
  <a href="https://github.com/sethmills21/SONIC/releases">Releases</a> ·
  <a href="./CHANGELOG.md">Changelog</a> ·
  <a href="./CONTRIBUTING.md">Contributing</a> ·
  <a href="./SECURITY.md">Security</a> ·
  <a href="./LICENSE">MIT License</a> ·
  Pair with <a href="https://github.com/Pipedream-Ventures/hush">Hush</a>
</p>
<p align="center">
  <a href="https://github.com/Pipedream-Ventures"><img src="./assets/pipedream-seal-whiteboard.png" width="120" alt="Pipedream Ventures"></a><br>
  Made by <a href="https://github.com/sethmills21">Seth Miller</a> at <a href="https://github.com/Pipedream-Ventures">Pipedream Ventures</a>
</p>
