/** Pinned pill at the bottom of a panel suggesting what to say next. Voice drives the app. */
export function VoiceHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="voice-hint">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path
          fill="currentColor"
          d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"
        />
      </svg>
      <span>{children}</span>
    </div>
  );
}
