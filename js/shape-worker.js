// Sculpts rocks off the main thread, so that switching between them never stutters.
import { sculpt } from './shapes.js';
onmessage = ({ data: { name, n } }) => { const g = sculpt(name, n); postMessage({ name, ...g }, [g.pos.buffer, g.nor.buffer, g.idx.buffer]); };
