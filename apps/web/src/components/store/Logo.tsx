/** The Orbyte mark: a ring with one probe-yellow point on its orbit, and the wordmark. */
export function Logo({ name = "Orbyte" }: { name?: string }) {
  return (
    <span className="logo">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
        <circle cx="16" cy="16" r="10.5" fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="23.4" cy="8.6" r="3.6" fill="var(--probe)" stroke="var(--sweep)" strokeWidth="1.6" />
      </svg>
      <span className="logo-word">{name}</span>
    </span>
  );
}
