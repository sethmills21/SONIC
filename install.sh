#!/usr/bin/env bash
set -e

# Sonic — terminal music player
# https://github.com/sethmills21/sonic

BOLD="\033[1m"
DIM="\033[2m"
GREEN="\033[32m"
RED="\033[31m"
YELLOW="\033[33m"
CYAN="\033[36m"
RESET="\033[0m"

info()  { echo -e "${CYAN}${BOLD}==>${RESET} $1"; }
ok()    { echo -e "${GREEN}${BOLD} ✓${RESET} $1"; }
warn()  { echo -e "${YELLOW}${BOLD} !${RESET} $1"; }
fail()  { echo -e "${RED}${BOLD} ✗${RESET} $1"; exit 1; }

echo ""
echo -e "${BOLD}  SONIC${RESET} — terminal music player"
echo ""

# --- Detect OS ---
OS="unknown"
if [[ "$OSTYPE" == "darwin"* ]]; then
  OS="macos"
elif [[ "$OSTYPE" == "linux"* ]]; then
  OS="linux"
else
  fail "Unsupported platform: $OSTYPE (macOS and Linux only)"
fi

# --- Check Node.js ---
info "Checking Node.js..."
if command -v node &>/dev/null; then
  NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
  if [[ "$NODE_VERSION" -ge 22 ]]; then
    ok "Node.js $(node -v)"
  else
    fail "Node.js 22+ required (found $(node -v)). Update at https://nodejs.org"
  fi
else
  fail "Node.js not found. Install 22+ from https://nodejs.org"
fi

for tool in npm git; do
  command -v "$tool" >/dev/null || fail "Install $tool and run this installer again."
done

missing=()
for tool in yt-dlp mpv; do
  if ! "$tool" --version >/dev/null 2>&1; then
    missing+=("$tool")
  fi
done

if (( ${#missing[@]} )); then
  info "Installing ${missing[*]}..."
  if [[ "$OS" == "macos" ]]; then
    command -v brew >/dev/null || fail "Install ${missing[*]} or get Homebrew at https://brew.sh"
    brew install "${missing[@]}"
  elif command -v apt-get >/dev/null; then
    SUDO=""
    if (( EUID != 0 )); then
      command -v sudo >/dev/null || fail "Install ${missing[*]} with your package manager."
      SUDO=sudo
    fi
    $SUDO apt-get update -qq
    $SUDO apt-get install -y "${missing[@]}"
  else
    fail "Install ${missing[*]} with your package manager and run this installer again."
  fi
fi

# --- Install Sonic ---
info "Installing Sonic..."

INSTALL_DIR="${HOME}/.sonic"

if [[ -d "$INSTALL_DIR/.git" ]]; then
  info "Updating Sonic..."
  git -C "$INSTALL_DIR" pull --ff-only origin main
else
  git clone https://github.com/sethmills21/SONIC.git "$INSTALL_DIR"
fi
cd "$INSTALL_DIR"
npm ci --no-fund --no-audit
node bin/sonic.js doctor

# --- Create symlink ---
info "Linking sonic command..."

BIN_DIR="${HOME}/.local/bin"
mkdir -p "$BIN_DIR"

ln -sf "${INSTALL_DIR}/bin/sonic.js" "${BIN_DIR}/sonic"

# Check if BIN_DIR is in PATH
if [[ ":$PATH:" != *":${BIN_DIR}:"* ]]; then
  warn "${BIN_DIR} is not in your PATH"
  echo ""
  echo "  Run this now and add it to ~/.zshrc or ~/.bashrc for future sessions:"
  echo ""
  echo -e "    ${DIM}export PATH=\"\$HOME/.local/bin:\$PATH\"${RESET}"
  echo ""
fi

echo ""
echo -e "${GREEN}${BOLD}  Sonic installed!${RESET}"
echo ""
echo -e "  Run: ${BOLD}sonic${RESET}            — open the picker"
echo -e "  Run: ${BOLD}sonic \"lofi\"${RESET}     — search and play"
echo -e "  Run: ${BOLD}sonic doctor${RESET}      — verify setup"
echo ""
echo -e "  ${DIM}Spotify (optional): run sonic connect${RESET}"
echo ""
