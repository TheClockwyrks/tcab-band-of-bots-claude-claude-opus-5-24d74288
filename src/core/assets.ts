/** Asset registry. Images and audio live in src/assets and are resolved by Vite so the
 *  build works from any base path (every URL comes back page-relative). */

const imageUrls = import.meta.glob("../assets/img/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const audioUrls = import.meta.glob("../assets/sfx/*.wav", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const musicUrls = import.meta.glob("../assets/music/*.wav", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.[a-z0-9]+$/i, "");

export const images: Record<string, HTMLImageElement> = {};
export const audioBuffers: Record<string, AudioBuffer> = {};
export const musicPaths: Record<string, string> = {};

export function img(name: string): HTMLImageElement | undefined { return images[name]; }

export async function loadImages(onProgress: (frac: number, label: string) => void) {
  const entries = Object.entries(imageUrls);
  let done = 0;
  await Promise.all(entries.map(([path, url]) => new Promise<void>((res) => {
    const im = new Image();
    im.onload = im.onerror = () => {
      images[baseName(path)] = im;
      done++;
      onProgress(done / entries.length, "loading plates");
      res();
    };
    im.src = url;
  })));
  for (const [path, url] of Object.entries(musicUrls)) musicPaths[baseName(path)] = url;
}

export async function loadAudio(ctx: AudioContext, onProgress: (frac: number) => void) {
  const entries = Object.entries(audioUrls);
  let done = 0;
  await Promise.all(entries.map(async ([path, url]) => {
    try {
      const buf = await fetch(url).then((r) => r.arrayBuffer());
      audioBuffers[baseName(path)] = await ctx.decodeAudioData(buf);
    } catch { /* a missing sound must never stop the game */ }
    done++;
    onProgress(done / entries.length);
  }));
}

export async function loadMusic(ctx: AudioContext, name: string): Promise<AudioBuffer | null> {
  const url = musicPaths[name];
  if (!url) return null;
  try {
    const buf = await fetch(url).then((r) => r.arrayBuffer());
    return await ctx.decodeAudioData(buf);
  } catch { return null; }
}
