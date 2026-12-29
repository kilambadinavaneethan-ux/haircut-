// One clock drives the story bar, the camera and the local demonstrations.
export const STORY_MS = 5600;
export const QUEUE_CUES = [1650, 3300] as const;
export const BOOKING_CUES = [1950] as const;
export const STORY_TRANSITION_MS = 300;

export function remainingStoryTime(elapsed: number, ranFor: number) {
  return Math.max(0, STORY_MS - elapsed - Math.max(0, ranFor));
}

export function storySwipe(dx: number, dy: number, width: number) {
  if (Math.abs(dx) < Math.min(54, width * 0.12) || Math.abs(dx) < Math.abs(dy) * 1.4) return 0;
  return dx < 0 ? 1 : -1;
}

export function storyDestination(index: number, direction: number, count: number) {
  return Math.max(0, Math.min(index + direction, count - 1));
}

export function canAutoAdvance(
  motion: boolean,
  last: boolean,
  overflow: boolean,
  fontScale: number
) {
  return motion && !last && !overflow && fontScale <= 1.25;
}
