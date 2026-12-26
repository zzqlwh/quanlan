/** Only for a user's explicit cue jump when HTTP media has arrived but cannot seek. */
export const SEEK_MAX_BYTES = 12 * 1024 * 1024;
export const SEEK_TIMEOUT_MS = 12000;
type Ranges = Pick<TimeRanges, "length" | "start" | "end">;
function inRange(ranges: Ranges, target: number) {
  for (let i = 0; i < ranges.length; i++) if (ranges.start(i) <= target && target <= ranges.end(i)) return true;
  return false;
}
export function needsBufferedSeekRecovery(ready: number, seekable: Ranges, buffered: Ranges, target: number) {
  return ready >= 2 && Number.isFinite(target) && target > 0 && inRange(buffered, target) && !inRange(seekable, target);
}

/** Same public MP4, at most one bounded response, no credentials or redirects. */
export async function readSeekBlob(source: string, origin: string, signal: AbortSignal, read = fetch) {
  const url = new URL(source, origin);
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol) || !url.pathname.endsWith(".mp4")) throw new Error("unsafe media source");
  signal.throwIfAborted();
  const response = await read(url.href, {signal, mode:"same-origin", credentials:"omit", redirect:"error", cache:"force-cache"});
  if (!response.ok || response.status !== 200 || response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "video/mp4") {
    void response.body?.cancel().catch(() => {}); throw new Error("media unavailable");
  }
  const length = Number(response.headers.get("Content-Length"));
  if (length > SEEK_MAX_BYTES || !response.body) {
    void response.body?.cancel().catch(() => {}); throw new Error("media too large");
  }
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const {value, done} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > SEEK_MAX_BYTES) throw new Error("media too large");
      chunks.push(value.slice().buffer);
    }
  } catch (error) { void reader.cancel().catch(() => {}); throw error; }
  finally { reader.releaseLock(); }
  signal.throwIfAborted();
  if (!received || (length > 0 && received !== length)) throw new Error("incomplete media");
  return new Blob(chunks, {type:"video/mp4"});
}
