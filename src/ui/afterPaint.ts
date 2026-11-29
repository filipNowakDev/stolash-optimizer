/**
 * Runs once the browser has shown what is on the page now. A calculation that
 * holds the main thread would otherwise start before its own "working" sign is
 * drawn. A frame is asked for, and the work queued behind it.
 */
export function afterPaint(run: () => void): void {
  requestAnimationFrame(() => setTimeout(run, 0));
}
