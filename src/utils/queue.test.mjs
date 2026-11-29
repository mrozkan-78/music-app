import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendToSourceQueue,
  clearManualQueue,
  createInitialQueueState,
  cycleQueueRepeat,
  enqueueLast,
  enqueueManyLast,
  enqueueNext,
  getNextQueueState,
  getPrevQueueState,
  getUpcomingSourceIds,
  hydrateQueueFromStorage,
  jumpToManualItem,
  jumpToUpcomingSourceItem,
  moveManualQueueItem,
  moveUpcomingSourceItem,
  removeFromManualQueue,
  removeFromUpcomingSource,
  serializeQueueForStorage,
  setPlaybackSource,
  toggleQueueShuffle,
} from './queue.ts';

const reverseShuffle = (ids, anchorId) => {
  const rest = anchorId ? ids.filter((id) => id !== anchorId).reverse() : [...ids].reverse();
  return anchorId ? [anchorId, ...rest] : rest;
};

test('enqueueNext adds to front and enqueueLast / enqueueManyLast append to end', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3'],
    0,
    'Ana Sayfa'
  );
  state = enqueueLast(state, 'm1');
  state = enqueueNext(state, 'm0');
  state = enqueueManyLast(state, ['m2', 'm3']);

  assert.deepEqual(state.manualQueue, ['m0', 'm1', 'm2', 'm3']);
  assert.deepEqual(getUpcomingSourceIds(state), ['s2', 's3']);
});

test('manualQueue plays with priority before source tracks and keeps sourceIndex intact', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3'],
    0,
    'Playlist A'
  );
  state = enqueueLast(state, 'm1');
  state = enqueueNext(state, 'm0');

  // Next #1 -> m0 (sourceIndex still 0)
  let step = getNextQueueState(state, { autoAdvance: true });
  assert.equal(step.nextId, 'm0');
  assert.equal(step.state.sourceIndex, 0);
  assert.deepEqual(step.state.manualQueue, ['m1']);

  // Next #2 -> m1 (sourceIndex still 0)
  step = getNextQueueState(step.state, { autoAdvance: true });
  assert.equal(step.nextId, 'm1');
  assert.equal(step.state.sourceIndex, 0);
  assert.deepEqual(step.state.manualQueue, []);

  // Next #3 -> s2 from source!
  step = getNextQueueState(step.state, { autoAdvance: true });
  assert.equal(step.nextId, 's2');
  assert.equal(step.state.sourceIndex, 1);
});

test('moveManualQueueItem, moveUpcomingSourceItem, remove, and clear work cleanly', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3', 's4'],
    0,
    'Albüm'
  );
  state = enqueueManyLast(state, ['m1', 'm2', 'm3']);

  state = moveManualQueueItem(state, 2, 0);
  assert.deepEqual(state.manualQueue, ['m3', 'm1', 'm2']);

  state = removeFromManualQueue(state, 1);
  assert.deepEqual(state.manualQueue, ['m3', 'm2']);

  state = moveUpcomingSourceItem(state, 2, 0);
  assert.deepEqual(getUpcomingSourceIds(state), ['s4', 's2', 's3']);

  state = removeFromUpcomingSource(state, 1);
  assert.deepEqual(getUpcomingSourceIds(state), ['s4', 's3']);

  state = clearManualQueue(state);
  assert.deepEqual(state.manualQueue, []);
});

test('toggleQueueShuffle shuffles sourceOrder while leaving manualQueue untouched', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3', 's4'],
    0,
    'Sanatçı'
  );
  state = enqueueManyLast(state, ['m1', 'm2']);

  state = toggleQueueShuffle(state, reverseShuffle);
  assert.equal(state.isShuffle, true);
  assert.deepEqual(state.manualQueue, ['m1', 'm2']);
  assert.deepEqual(state.sourceOrder, ['s1', 's4', 's3', 's2']);
  assert.equal(state.sourceIndex, 0);

  // Turning shuffle off restores original source order
  state = toggleQueueShuffle(state, reverseShuffle);
  assert.equal(state.isShuffle, false);
  assert.deepEqual(state.manualQueue, ['m1', 'm2']);
  assert.deepEqual(state.sourceOrder, ['s1', 's2', 's3', 's4']);
});

test('repeat modes (off, all, one) and prev history work correctly', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2'],
    1,
    'Ana Sayfa'
  );

  // repeatMode = off -> autoAdvance stops at end
  let step = getNextQueueState(state, { autoAdvance: true });
  assert.equal(step.shouldStop, true);
  assert.equal(step.nextId, null);

  // cycle -> all -> wraps to s1
  state = cycleQueueRepeat(state);
  assert.equal(state.repeatMode, 'all');
  step = getNextQueueState(state, { autoAdvance: true });
  assert.equal(step.shouldStop, false);
  assert.equal(step.nextId, 's1');

  // prev pops history back to s2
  const prevStep = getPrevQueueState(step.state);
  assert.equal(prevStep.prevId, 's2');

  // cycle -> one -> autoAdvance replays current song
  state = cycleQueueRepeat(state);
  assert.equal(state.repeatMode, 'one');
  step = getNextQueueState(state, { autoAdvance: true });
  assert.equal(step.nextId, 's2');
});

test('jumpToManualItem and jumpToUpcomingSourceItem jump accurately', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3'],
    0,
    'Ana Sayfa'
  );
  state = enqueueManyLast(state, ['m1', 'm2', 'm3']);

  const j1 = jumpToManualItem(state, 1);
  assert.equal(j1.targetId, 'm2');
  assert.deepEqual(j1.state.manualQueue, ['m3']);

  const j2 = jumpToUpcomingSourceItem(j1.state, 1);
  assert.equal(j2.targetId, 's3');
  assert.equal(j2.state.sourceIndex, 2);
});

test('serializeQueueForStorage and hydrateQueueFromStorage store only IDs and filter removed IDs', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 's3'],
    0,
    'Yol Şarkıları'
  );
  state = enqueueManyLast(state, ['m1', 'deleted_id']);
  const serialized = serializeQueueForStorage(state);

  assert.equal('audioUrl' in serialized, false);
  const restored = hydrateQueueFromStorage(
    serialized,
    new Set(['s1', 's2', 'm1'])
  );
  assert.equal(restored.currentId, 's1');
  assert.deepEqual(restored.manualQueue, ['m1']);
  assert.deepEqual(restored.sourceOrder, ['s1', 's2']);
  assert.equal(restored.sourceLabel, 'Yol Şarkıları');
});

test('appendToSourceQueue appends unique tracks for radio and preserves smartRecommendedIds', () => {
  let state = setPlaybackSource(
    createInitialQueueState(),
    ['s1', 's2', 'rec1'],
    0,
    'Radyo · Nova',
    { smartRecommendedIds: ['rec1'] }
  );
  state = appendToSourceQueue(state, ['s2', 's3', 's4']);
  assert.deepEqual(state.sourceOrder, ['s1', 's2', 'rec1', 's3', 's4']);
  assert.equal(state.sourceIndex, 0);
  assert.deepEqual(state.smartRecommendedIds, ['rec1']);

  // Switching source clears smartRecommendedIds unless provided
  const nextSource = setPlaybackSource(state, ['a1', 'a2'], 0, 'Ana Sayfa');
  assert.deepEqual(nextSource.smartRecommendedIds, []);
});
