// The loading screen: a stone on its way from the Moon. It moves on the compositor, so it glides on while the page is busy.
import { t, nf } from './i18n.js';

const MOON = 384400, $ = id => document.getElementById(id);
// What there is to load, in the order it is talked about, with a rough share of the time
const PARTS = [
  ['earth', 14, 'Loading the map of Earth'], ['heights', 6, 'Loading the map of Earth'], ['clouds', 6, 'Adding clouds and city lights'], ['night', 4, 'Adding clouds and city lights'], ['moon', 1, 'Adding clouds and city lights'],
  ['people', 6, 'Counting eight billion people'], ['towns', 3, 'Counting eight billion people'], ['table', 1, 'Counting eight billion people'], ['rock', 6, 'Carving the asteroid'], ['noise', 3, 'Mixing fire and smoke'], ['smoke', 6, 'Mixing fire and smoke'],
  ['shaders', 18, 'Preparing the graphics. The first visit takes longest.'], ['first', 16, 'Preparing the graphics. The first visit takes longest.'], ['space', 10, 'Preparing the graphics. The first visit takes longest.'],
];
const TOTAL = PARTS.reduce((s, p) => s + p[1], 0);

export class Loader {
  constructor(still) {
    this.box = $('loader'); this.run = $('loadRun'); this.left = new Map(PARTS.map(p => [p[0], p])); this.still = still; this.on = true;
    this.show(); const tick = () => { if (!this.on) return; this.count(); requestAnimationFrame(tick); }; tick();
  }
  /** Resolves once the screen has really been drawn. */
  paint() { return new Promise(ok => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 200); }); }
  get share() { let s = TOTAL; for (const p of this.left.values()) s -= p[1]; return s / TOTAL; }
  done(name) { if (this.left.delete(name)) this.show(); }
  show() {
    const next = this.left.values().next().value, at = this.share; this.box.setAttribute('aria-valuenow', Math.round(at * 100));
    // Creep towards the next milestone while waiting for it
    this.move(next && !this.still ? at + next[1] / TOTAL * 0.7 : at, next ? 1 + next[1] * 0.3 : 0.45); if (next) { const s = t(next[2]); if ($('loadWhat').textContent !== s) $('loadWhat').textContent = s; }
  }
  move(k, seconds) { this.run.style.transitionDuration = `${seconds}s`; this.run.style.transform = `translateX(${(k * 100).toFixed(2)}%)`; }
  /** The figure follows wherever the stone is right now. */
  count() {
    const a = this.run.getBoundingClientRect(), b = this.run.parentElement.getBoundingClientRect(), k = Math.min(1, Math.max(0, (a.left - b.left) / b.width)), s = nf(Math.round(MOON * (1 - k) / 100) * 100);
    if ($('loadFar').textContent !== s) $('loadFar').textContent = s;
  }
  fail(text) { this.on = false; this.box.classList.add('failed'); $('loadWhat').textContent = text; }
  finish() { this.left.clear(); this.show(); setTimeout(() => this.box.classList.add('gone'), 420); setTimeout(() => { this.on = false; this.box.remove(); }, 1300); }
}
