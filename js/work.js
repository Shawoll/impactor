// Heavy sums go to a few background threads, so the page never freezes. Without threads the same code runs here.
const TASKS = {
  noise2: async () => (await import('./decode.js')).noise2D(),
  noise3: async () => (await import('./decode.js')).noise3D(),
  heights: async a => (await import('./decode.js')).heights(a),
  place: async a => (await import('./decode.js')).place(a),
  sea: async ({ km, n, cell, float, wet, list }) => { const d = await import('./decode.js'), q = d.heightData(km, n, n, cell, false, float, wet); if (list) d.lower(q, cell, list, float, true); return q; },
  lower: async ({ km, w, tex, cell, list, float }) => (await import('./decode.js')).lower({ km, w, tex }, cell, list, float, true),
  picture: async a => (await import('./decode.js')).picture(a),
  bytes: async path => (await import('./decode.js')).gunzip(path),
  sculpt: async ({ name, n }) => (await import('./shapes.js')).sculpt(name, n),
};
const inside = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;

/** Every buffer in a result, so it can be handed over instead of copied. */
function buffers(v, out = new Set()) {
  if (ArrayBuffer.isView(v)) out.add(v.buffer); else if (v && typeof v === 'object' && !(v.length > 200)) for (const k in v) buffers(v[k], out);
  return out;
}
if (inside) onmessage = async ({ data: { id, task, args } }) => {
  try { const ok = await TASKS[task](args); postMessage({ id, ok }, [...buffers(ok)]); } catch (e) { postMessage({ id, error: e.message }); }
};

const pool = [], jobs = new Map(), SIZE = Math.min(4, Math.max(2, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2)); let next = 0, broken = false;
function hire() {
  const w = new Worker(new URL('./work.js', import.meta.url), { type: 'module' }); w.busy = 0;
  w.onmessage = ({ data }) => { const j = jobs.get(data.id); if (!j) return; jobs.delete(data.id); w.busy--; data.error ? j.no(new Error(data.error)) : j.ok(data.ok); };
  // A thread that can't start hands its jobs back to the page
  w.onerror = () => { broken = true; for (const [id, j] of jobs) if (j.w === w) { jobs.delete(id); TASKS[j.task](j.args).then(j.ok, j.no); } };
  pool.push(w); return w;
}
/** Run a task by name. Resolves with its result. */
export function work(task, args) {
  if (broken || typeof Worker !== 'function') return TASKS[task](args);
  const w = pool.find(q => !q.busy) ?? (pool.length < SIZE ? hire() : pool.reduce((a, b) => a.busy <= b.busy ? a : b)); w.busy++;
  return new Promise((ok, no) => { const id = ++next; jobs.set(id, { ok, no, w, task, args }); w.postMessage({ id, task, args }); });
}
