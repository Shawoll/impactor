import * as T from '../vendor/three.min.js';
import { get, gunzip } from './decode.js';
import { work } from './work.js';

export async function loadImage(renderer, path, { srgb = true, repeatX = false, small = false } = {}) {
  const q = await work('picture', { path, small }).catch(() => null);   // older browsers can't draw in the background
  const bmp = q ? null : await createImageBitmap(await (await get(path)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = q ? new T.DataTexture(q.data, q.w, q.h, T.RGBAFormat) : new T.Texture(bmp);
  t.flipY = false;
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = repeatX ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true; t.needsUpdate = true;
  renderer.initTexture(t);
  bmp?.close(); if (q) { t.image.data = null; t.userData.tiny = q.tiny; }   // it lives on the graphics card now
  return t;
}

/** A height field from the background thread (or made here) as one filterable texture. */
export function heightTexture({ km, w, h, tex, tide }, wrap = false) {
  const t = new T.DataTexture(tex, w, h, T.RGFormat, tex instanceof Float32Array ? T.FloatType : T.HalfFloatType);
  t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.needsUpdate = true; t.userData = { km, w, h, tide };
  return t;
}

export function noiseTexture2D(data, size = 512) {
  const t = new T.DataTexture(data, size, size, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export function noiseTexture3D(data, size = 64) {
  const t = new T.Data3DTexture(data, size, size, size);
  t.format = T.RGFormat; t.type = T.UnsignedByteType; t.unpackAlignment = 1; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Street lines as [kind, count, x, z, ...], in half metres. */
export const loadStreets = async path => { const b = await gunzip(path); return new Int16Array(b.slice().buffer); };
export const loadText = async path => (await get(path)).text();
export const loadBytes = gunzip;
export const loadJSON = async path => (await get(path)).json();

