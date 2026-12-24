// Pictures and videos of what is on screen, with a caption drawn in.
const load = () => Promise.all([document.fonts.load('600 40px Anybody', 'aľ'), document.fonts.load('400 20px Archivo', 'aľ')]).catch(() => {});

export class Capture {
  constructor(canvas) { this.src = canvas; this.want = null; this.rec = null; }
  size(max) { const k = Math.min(1, max / Math.max(this.src.width, this.src.height)); return [Math.round(this.src.width * k / 2) * 2, Math.round(this.src.height * k / 2) * 2]; }
  paint(g, w, h, { title, sub, clock }) {
    g.drawImage(this.src, 0, 0, w, h); const u = Math.min(w, h) / 100, m = 5 * u, wide = w - 2 * m;
    const s = g.createLinearGradient(0, h - 34 * u, 0, h); s.addColorStop(0, 'rgb(4 7 11 / 0)'); s.addColorStop(1, 'rgb(4 7 11 / .88)'); g.fillStyle = s; g.fillRect(0, h - 34 * u, w, 34 * u);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#e6e9e8'; g.font = `560 ${5.4 * u}px Anybody, sans-serif`; g.fillText(title, m, h - m - 4.6 * u, wide);
    g.font = `400 ${2.7 * u}px Archivo, sans-serif`; g.fillStyle = '#c4cccf'; g.fillText(sub, m, h - m, wide * 0.7);
    g.textAlign = 'right'; g.font = `640 ${2.7 * u}px Anybody, sans-serif`; g.fillText('Impactor', w - m, h - m);
    if (clock) { g.textAlign = 'left'; g.font = `520 ${4 * u}px Anybody, sans-serif`; g.fillStyle = '#e6e9e8'; g.fillText(clock, m, m + 3 * u); }
    g.textAlign = 'right'; g.font = `400 ${1.5 * u}px Archivo, sans-serif`; g.fillStyle = 'rgb(200 208 210 / .75)'; g.fillText('Sentinel-2 cloudless by EOX, NASA, © OpenStreetMap contributors', w - m, h - 1.6 * u);
  }
  /** Resolves with a PNG of the next frame. */
  async picture(text) {
    await load(); return new Promise((ok, no) => { this.want = () => { const c = document.createElement('canvas'), [w, h] = this.size(2560); c.width = w; c.height = h; this.paint(c.getContext('2d'), w, h, text()); c.toBlob(b => b ? ok(b) : no(new Error('No picture')), 'image/png'); }; });
  }
  static get canRecord() { return typeof MediaRecorder === 'function' && 'captureStream' in HTMLCanvasElement.prototype; }
  async start(text, audio) {
    await load(); const c = document.createElement('canvas'), [w, h] = this.size(1280); c.width = w; c.height = h; const g = c.getContext('2d'), stream = c.captureStream(30); if (audio) stream.addTrack(audio);
    const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9e6 }), parts = [];
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    this.rec = { r, frame: () => this.paint(g, w, h, text()), done: new Promise((ok, no) => { r.onstop = () => ok(new Blob(parts, { type: type.split(';')[0] })); r.onerror = e => no(e.error ?? new Error('Recording failed')); }) };
    this.rec.frame(); r.start(500);
  }
  async stop() { const q = this.rec; this.rec = null; if (!q) return null; if (q.r.state !== 'inactive') q.r.stop(); return Promise.race([q.done, new Promise((_, no) => setTimeout(() => no(new Error('The recorder never finished')), 8000))]); }
  /** Call straight after drawing, while the frame is still there. */
  frame() { if (this.want) { const f = this.want; this.want = null; f(); } this.rec?.frame(); }
}
export async function hand(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
