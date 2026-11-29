// A turning ring. A plain element turned by CSS goes on turning while a
// calculation holds the main thread, which an animated drawing would not.
export function Spinner() {
  return (
    <span
      aria-hidden="true"
      data-testid="spinner"
      className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}
