interface ErrorBannerProps {
  message: string;
  onDismiss: () => void;
  className?: string;
}

export function ErrorBanner({ message, onDismiss, className = '' }: ErrorBannerProps) {
  return (
    <div className={`banner banner--error ${className}`} role="alert">
      <span>{message}</span>
      <button
        type="button"
        className="btn btn--quiet btn--sm"
        onClick={onDismiss}
        aria-label="Dismiss error message"
      >
        Dismiss
      </button>
    </div>
  );
}
