import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_CUES,
  QUEUE_CUES,
  STORY_MS,
  canAutoAdvance,
  storyDestination,
  storySwipe,
  remainingStoryTime
} from './src/screens/Auth/storyTiming';

test('story swipes follow the intended direction and let vertical scrolling continue', () => {
  for (const width of [320, 360, 390, 412, 430, 768]) {
    assert.equal(storySwipe(-80, 9, width), 1);
    assert.equal(storySwipe(70, -12, width), -1);
    assert.equal(storySwipe(-90, 120, width), 0);
    assert.equal(storySwipe(15, 0, width), 0);
  }
  assert.equal(storyDestination(0, -1, 4), 0);
  assert.equal(storyDestination(0, 1, 4), 1);
  assert.equal(storyDestination(3, 1, 4), 3);
  assert.equal(storyDestination(2, -1, 4), 1);
});

test('pauses and foreground resumes consume only the time spent playing', () => {
  assert.ok(STORY_MS >= 5000 && STORY_MS <= 6000);
  const first = remainingStoryTime(0, 900);
  const resumed = remainingStoryTime(STORY_MS - first, 875);
  assert.equal(resumed, STORY_MS - 1775);
  assert.equal(remainingStoryTime(1775, -500), resumed);
  assert.equal(remainingStoryTime(1775, 10000), 0);
  assert.ok(QUEUE_CUES[0] > 900 && QUEUE_CUES[0] < 1775);
  assert.ok(QUEUE_CUES[1] > 1775 && QUEUE_CUES[1] < STORY_MS);
  assert.ok(BOOKING_CUES[0] > 0 && BOOKING_CUES[0] < STORY_MS);
});

test('manual navigation is required for the last slide, accessibility, scrolling and larger text', () => {
  assert.equal(canAutoAdvance(true, false, false, 1), true);
  assert.equal(canAutoAdvance(true, true, false, 1), false);
  assert.equal(canAutoAdvance(false, false, false, 1), false);
  assert.equal(canAutoAdvance(true, false, true, 1), false);
  assert.equal(canAutoAdvance(true, false, false, 1.3), false);
});
