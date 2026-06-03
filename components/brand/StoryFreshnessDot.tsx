/**
 * <StoryFreshnessDot /> — Plan P5.C092.
 *
 * A 6px sage dot rendered next to a seller's name/avatar when
 * their story has been updated within the last 90 days. Tiny by
 * design — the signal should hint at activity, not announce it.
 *
 * Visible-text aria description so it's not silent for screen
 * readers; tooltip surfaces a longer explanation on hover.
 */

export function StoryFreshnessDot({ className = "" }: { className?: string }) {
  return (
    <span
      className={`bg-sage inline-block h-1.5 w-1.5 rounded-full ${className}`}
      role="img"
      aria-label="Story updated recently"
      title="This seller refreshed their story within the last 90 days."
    />
  );
}
