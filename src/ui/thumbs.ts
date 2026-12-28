// Gambar komponen hasil potretan model 3D (dibuat oleh tools/thumbs/render.mjs).
const FILES = import.meta.glob('./thumbs/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
export const thumb = (id: string) => FILES[`./thumbs/${id}.webp`];
