import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { unlinkSync, existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export class Player extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.socket = null;
    this.reqId = 0;
    this.pending = new Map();
    this.observers = new Map();
    this.position = 0;
    this.duration = 0;
    this.paused = false;
    this.playing = false;
    this.volume = 100;
    this._buffer = '';
    this.socketPath = join(tmpdir(), `sonic-mpv-${process.pid}.sock`);
    this._endedEmitted = false;
  }

  async play(url) {
    await this.stop();
    this._endedEmitted = false;

    this._cleanupSocketFile();

    const proc = spawn('mpv', [
      '--no-video',
      '--really-quiet',
      '--no-terminal',
      `--input-ipc-server=${this.socketPath}`,
      '--ytdl-format=bestaudio/best',
      '--media-controls=yes',
      '--', url
    ], { stdio: 'ignore', detached: false });
    this.proc = proc;

    // A stopped mpv exits after the next one starts; only the current
    // process may end playback, or skipping a track skips two.
    const ready = Promise.withResolvers();
    this.starting = ready;
    const onExit = (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this._cleanupSocketFile();
      this._finish(code !== 0);
    };
    proc.once('exit', onExit);
    proc.once('error', () => onExit(1));

    this._waitForSocket(proc)
      .then(() => this._connect(proc))
      .then(() => {
        if (this.proc === proc) this._watchPlayback();
      })
      .catch(ready.reject);

    const timeout = setTimeout(() => ready.reject(new Error('stream timed out')), 45000);
    try {
      await ready.promise;
    } finally {
      clearTimeout(timeout);
    }
  }

  _finish(failed) {
    if (this._endedEmitted) return;
    this._endedEmitted = true;
    this.playing = false;
    if (this.starting) {
      this.starting.reject(new Error('could not start this track'));
    } else {
      this.emit(failed ? 'failed' : 'ended');
    }
  }

  _watchPlayback() {
    this.paused = false;
    this.position = 0;
    this.duration = 0;

    if (this.volume !== 100) {
      this._command(['set_property', 'volume', this.volume]);
    }

    this._observe('playback-time', (v) => {
      this.position = v || 0;
      if (this.starting && Number.isFinite(v)) {
        this.playing = true;
        this.starting.resolve();
        this.starting = null;
      }
    });
    this._observe('duration', (v) => { this.duration = v || 0; });
    this._observe('pause', (v) => {
      const wasPaused = this.paused;
      this.paused = !!v;
      if (this.paused !== wasPaused) this.emit('pause', this.paused);
    });
  }

  async togglePause() {
    if (!this.socket) return;
    await this._command(['cycle', 'pause']);
  }

  async seekRelative(seconds) {
    if (!this.socket) return;
    await this._command(['seek', seconds, 'relative']);
  }

  async setVolume(vol) {
    if (!this.socket) return;
    this.volume = Math.max(0, Math.min(150, vol));
    await this._command(['set_property', 'volume', this.volume]);
  }

  async stop() {
    this.starting?.reject(new Error('playback stopped'));
    this.starting = null;
    if (this.socket) {
      try { this.socket.destroy(); } catch {}
      this.socket = null;
    }
    if (this.proc) {
      const proc = this.proc;
      this.proc = null;
      try { proc.kill('SIGTERM'); } catch {}
      // Give mpv a moment to exit, then force kill
      setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
      }, 500);
    }
    this.playing = false;
    this.paused = false;
    this.position = 0;
    this.duration = 0;
    for (const { resolve } of this.pending.values()) resolve(null);
    this.pending.clear();
    this.observers.clear();
    this._buffer = '';
    this._cleanupSocketFile();
  }

  _waitForSocket(proc) {
    return new Promise((resolve, reject) => {
      let attempts = 0;
      const check = () => {
        if (this.proc !== proc) return reject(new Error('playback stopped'));
        if (existsSync(this.socketPath)) return resolve();
        if (++attempts > 50) return reject(new Error('mpv socket timeout'));
        setTimeout(check, 100);
      };
      check();
    });
  }

  _connect(proc) {
    return new Promise((resolve, reject) => {
      if (this.proc !== proc) return reject(new Error('playback stopped'));
      const socket = this.socket = createConnection(this.socketPath);

      socket.on('connect', () => resolve());
      socket.on('error', (err) => reject(err));

      socket.on('data', (data) => {
        if (this.socket !== socket) return;
        this._buffer += data.toString();
        const lines = this._buffer.split('\n');
        this._buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.request_id !== undefined && this.pending.has(msg.request_id)) {
              const { resolve } = this.pending.get(msg.request_id);
              this.pending.delete(msg.request_id);
              resolve(msg);
            }
            if (msg.event === 'property-change' && this.observers.has(msg.id)) {
              this.observers.get(msg.id)(msg.data);
            }
            if (msg.event === 'end-file' && msg.reason !== 'redirect') {
              this._finish(msg.reason === 'error');
            }
          } catch {}
        }
      });

      socket.on('close', () => {
        if (this.socket === socket) this.socket = null;
      });
    });
  }

  _command(args) {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('not connected'));
      const id = ++this.reqId;
      const msg = JSON.stringify({ command: args, request_id: id }) + '\n';
      this.pending.set(id, { resolve, reject });
      this.socket.write(msg);
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          resolve(null);
        }
      }, 5000);
    });
  }

  _observe(prop, callback) {
    const id = ++this.reqId;
    this.observers.set(id, callback);
    const msg = JSON.stringify({ command: ['observe_property', id, prop], request_id: id }) + '\n';
    if (this.socket) this.socket.write(msg);
  }

  _cleanupSocketFile() {
    if (existsSync(this.socketPath)) {
      try { unlinkSync(this.socketPath); } catch {}
    }
  }
}
