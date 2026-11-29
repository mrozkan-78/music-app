export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueState {
  currentId: string | null;
  /** User's manually queued song IDs — played with priority, unaffected by shuffle */
  manualQueue: string[];
  /** Original ordered list of song IDs from the active source */
  sourceList: string[];
  /** Active order of sourceList (shuffled if isShuffle=true, else identical to sourceList) */
  sourceOrder: string[];
  /** Current position inside sourceOrder (-1 if none) */
  sourceIndex: number;
  /** Display name of the current playback source */
  sourceLabel: string;
  /** Song IDs injected by Smart Shuffle so UI can badge them as 'akıllı öneri' */
  smartRecommendedIds: string[];
  /** Recently played song IDs for Previous button */
  history: string[];
  isShuffle: boolean;
  repeatMode: RepeatMode;
}

export interface PersistedQueueSnapshot {
  currentId: string | null;
  manualQueue: string[];
  sourceList: string[];
  sourceOrder: string[];
  sourceIndex: number;
  sourceLabel: string;
  smartRecommendedIds?: string[];
  isShuffle: boolean;
  repeatMode: RepeatMode;
}

export type ShuffleFn = (ids: readonly string[], anchorId?: string | null) => string[];

const MAX_HISTORY = 50;

export function defaultShuffleIds(
  ids: readonly string[],
  anchorId?: string | null
): string[] {
  if (ids.length <= 1) return [...ids];
  const hasAnchor = Boolean(anchorId && ids.includes(anchorId));
  const rest = hasAnchor
    ? ids.filter((id) => id !== anchorId)
    : [...ids];

  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }

  return hasAnchor && anchorId ? [anchorId, ...rest] : rest;
}

export function createInitialQueueState(
  sourceLabel = 'Ana Sayfa'
): QueueState {
  return {
    currentId: null,
    manualQueue: [],
    sourceList: [],
    sourceOrder: [],
    sourceIndex: -1,
    sourceLabel,
    smartRecommendedIds: [],
    history: [],
    isShuffle: false,
    repeatMode: 'off',
  };
}

function pushHistory(history: readonly string[], id: string | null): string[] {
  if (!id) return [...history];
  const next = [...history, id];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export function setPlaybackSource(
  state: QueueState,
  sourceIds: readonly string[],
  startIndex: number,
  sourceLabel: string,
  options?: {
    forceShuffle?: boolean;
    shuffleFn?: ShuffleFn;
    smartRecommendedIds?: readonly string[];
  }
): QueueState {
  if (sourceIds.length === 0) return state;

  const safeIndex = Math.max(0, Math.min(startIndex, sourceIds.length - 1));
  const startId = sourceIds[safeIndex];
  const nextShuffle = options?.forceShuffle ?? state.isShuffle;
  const shuffle = options?.shuffleFn ?? defaultShuffleIds;

  const sourceList = [...sourceIds];
  const sourceOrder = nextShuffle
    ? shuffle(sourceList, options?.forceShuffle ? undefined : startId)
    : [...sourceList];

  const nextCurrentId = options?.forceShuffle ? sourceOrder[0] : startId;
  const nextSourceIndex = sourceOrder.indexOf(nextCurrentId);
  const nextHistory =
    state.currentId && state.currentId !== nextCurrentId
      ? pushHistory(state.history, state.currentId)
      : state.history;

  return {
    ...state,
    currentId: nextCurrentId,
    sourceList,
    sourceOrder,
    sourceIndex: nextSourceIndex,
    sourceLabel: sourceLabel || 'Ana Sayfa',
    smartRecommendedIds: options?.smartRecommendedIds
      ? [...options.smartRecommendedIds]
      : [],
    history: nextHistory,
    isShuffle: nextShuffle,
  };
}

/**
 * Appends new unique song IDs to the end of the active source (used by Radio auto-refill)
 * without interrupting the current song, sourceIndex, or manualQueue.
 */
export function appendToSourceQueue(
  state: QueueState,
  songIds: readonly string[]
): QueueState {
  const existing = new Set(state.sourceOrder);
  const toAdd: string[] = [];
  for (const id of songIds) {
    if (id && !existing.has(id)) {
      existing.add(id);
      toAdd.push(id);
    }
  }
  if (toAdd.length === 0) return state;

  return {
    ...state,
    sourceList: [...state.sourceList, ...toAdd],
    sourceOrder: [...state.sourceOrder, ...toAdd],
  };
}

export function enqueueNext(state: QueueState, songId: string): QueueState {
  if (!songId) return state;
  return {
    ...state,
    manualQueue: [songId, ...state.manualQueue],
  };
}

export function enqueueLast(state: QueueState, songId: string): QueueState {
  if (!songId) return state;
  return {
    ...state,
    manualQueue: [...state.manualQueue, songId],
  };
}

export function enqueueManyLast(
  state: QueueState,
  songIds: readonly string[]
): QueueState {
  const valid = songIds.filter(Boolean);
  if (valid.length === 0) return state;
  return {
    ...state,
    manualQueue: [...state.manualQueue, ...valid],
  };
}

export function moveArrayItem<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= list.length ||
    toIndex < 0 ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function moveManualQueueItem(
  state: QueueState,
  fromIndex: number,
  toIndex: number
): QueueState {
  return {
    ...state,
    manualQueue: moveArrayItem(state.manualQueue, fromIndex, toIndex),
  };
}

export function removeFromManualQueue(
  state: QueueState,
  index: number
): QueueState {
  if (index < 0 || index >= state.manualQueue.length) return state;
  return {
    ...state,
    manualQueue: state.manualQueue.filter((_, i) => i !== index),
  };
}

export function clearManualQueue(state: QueueState): QueueState {
  if (state.manualQueue.length === 0) return state;
  return {
    ...state,
    manualQueue: [],
  };
}

export function getUpcomingSourceIds(state: QueueState): string[] {
  if (state.sourceOrder.length === 0) return [];
  const start = Math.max(0, state.sourceIndex + 1);
  return state.sourceOrder.slice(start);
}

export function moveUpcomingSourceItem(
  state: QueueState,
  fromUpcomingIndex: number,
  toUpcomingIndex: number
): QueueState {
  const offset = Math.max(0, state.sourceIndex + 1);
  const upcoming = state.sourceOrder.slice(offset);
  if (
    fromUpcomingIndex < 0 ||
    fromUpcomingIndex >= upcoming.length ||
    toUpcomingIndex < 0 ||
    toUpcomingIndex >= upcoming.length ||
    fromUpcomingIndex === toUpcomingIndex
  ) {
    return state;
  }

  const reorderedUpcoming = moveArrayItem(
    upcoming,
    fromUpcomingIndex,
    toUpcomingIndex
  );
  const nextSourceOrder = [
    ...state.sourceOrder.slice(0, offset),
    ...reorderedUpcoming,
  ];

  return {
    ...state,
    sourceOrder: nextSourceOrder,
    sourceList: state.isShuffle ? state.sourceList : nextSourceOrder,
  };
}

export function removeFromUpcomingSource(
  state: QueueState,
  upcomingIndex: number
): QueueState {
  const offset = Math.max(0, state.sourceIndex + 1);
  const absIndex = offset + upcomingIndex;
  if (absIndex < offset || absIndex >= state.sourceOrder.length) return state;

  const removedId = state.sourceOrder[absIndex];
  const nextSourceOrder = state.sourceOrder.filter((_, i) => i !== absIndex);
  const nextSourceList = state.sourceList.filter((id) => id !== removedId);

  return {
    ...state,
    sourceOrder: nextSourceOrder,
    sourceList: nextSourceList,
  };
}

/**
 * Toggles shuffle for the source list ONLY.
 * Manual queue items are never reordered or affected by shuffle.
 */
export function toggleQueueShuffle(
  state: QueueState,
  shuffleFn: ShuffleFn = defaultShuffleIds
): QueueState {
  const nextShuffle = !state.isShuffle;
  if (state.sourceList.length === 0) {
    return { ...state, isShuffle: nextShuffle };
  }

  const anchorId =
    state.sourceIndex >= 0 && state.sourceIndex < state.sourceOrder.length
      ? state.sourceOrder[state.sourceIndex]
      : state.currentId;

  const nextSourceOrder = nextShuffle
    ? shuffleFn(state.sourceList, anchorId)
    : [...state.sourceList];

  const nextSourceIndex = anchorId ? nextSourceOrder.indexOf(anchorId) : -1;

  return {
    ...state,
    isShuffle: nextShuffle,
    sourceOrder: nextSourceOrder,
    sourceIndex: nextSourceIndex,
  };
}

export function cycleQueueRepeat(state: QueueState): QueueState {
  const nextMode: RepeatMode =
    state.repeatMode === 'off'
      ? 'all'
      : state.repeatMode === 'all'
        ? 'one'
        : 'off';
  return { ...state, repeatMode: nextMode };
}

export function getNextQueueState(
  state: QueueState,
  options?: { autoAdvance?: boolean; shuffleFn?: ShuffleFn }
): { state: QueueState; nextId: string | null; shouldStop: boolean } {
  const autoAdvance = Boolean(options?.autoAdvance);
  const shuffle = options?.shuffleFn ?? defaultShuffleIds;

  // Repeat one replays current track on natural track finish
  if (autoAdvance && state.repeatMode === 'one' && state.currentId) {
    return { state, nextId: state.currentId, shouldStop: false };
  }

  // Layer 1 (Priority): manual queue
  if (state.manualQueue.length > 0) {
    const [nextId, ...restManual] = state.manualQueue;
    return {
      state: {
        ...state,
        currentId: nextId,
        manualQueue: restManual,
        history: pushHistory(state.history, state.currentId),
      },
      nextId,
      shouldStop: false,
    };
  }

  // Layer 2: upcoming songs from active source
  if (state.sourceOrder.length > 0) {
    const nextIdx = state.sourceIndex + 1;
    if (nextIdx < state.sourceOrder.length) {
      const nextId = state.sourceOrder[nextIdx];
      return {
        state: {
          ...state,
          currentId: nextId,
          sourceIndex: nextIdx,
          history: pushHistory(state.history, state.currentId),
        },
        nextId,
        shouldStop: false,
      };
    }

    // End of source reached
    if (state.repeatMode === 'all' || !autoAdvance) {
      const wrappedOrder =
        state.isShuffle && state.sourceList.length > 1
          ? shuffle(state.sourceList)
          : state.sourceOrder;
      const candidate =
        wrappedOrder.length > 1 && wrappedOrder[0] === state.currentId
          ? wrappedOrder[1]
          : wrappedOrder[0];
      const finalOrder =
        state.isShuffle && state.sourceList.length > 1
          ? shuffle(state.sourceList, candidate)
          : wrappedOrder;
      const finalIdx = finalOrder.indexOf(candidate);

      return {
        state: {
          ...state,
          currentId: candidate,
          sourceOrder: finalOrder,
          sourceIndex: finalIdx >= 0 ? finalIdx : 0,
          history: pushHistory(state.history, state.currentId),
        },
        nextId: candidate,
        shouldStop: false,
      };
    }
  }

  return { state, nextId: null, shouldStop: true };
}

export function getPrevQueueState(state: QueueState): {
  state: QueueState;
  prevId: string | null;
} {
  if (state.history.length > 0) {
    const prevId = state.history[state.history.length - 1];
    const nextHistory = state.history.slice(0, -1);
    const matchedIdx = state.sourceOrder.indexOf(prevId);
    return {
      state: {
        ...state,
        currentId: prevId,
        history: nextHistory,
        sourceIndex: matchedIdx >= 0 ? matchedIdx : state.sourceIndex,
      },
      prevId,
    };
  }

  if (state.sourceOrder.length > 0) {
    const baseIdx = state.sourceIndex >= 0 ? state.sourceIndex : 0;
    const prevIdx =
      (baseIdx - 1 + state.sourceOrder.length) % state.sourceOrder.length;
    const prevId = state.sourceOrder[prevIdx];
    return {
      state: {
        ...state,
        currentId: prevId,
        sourceIndex: prevIdx,
      },
      prevId,
    };
  }

  return { state, prevId: null };
}

export function jumpToManualItem(
  state: QueueState,
  manualIndex: number
): { state: QueueState; targetId: string | null } {
  if (manualIndex < 0 || manualIndex >= state.manualQueue.length) {
    return { state, targetId: null };
  }
  const targetId = state.manualQueue[manualIndex];
  const remainingManual = state.manualQueue.slice(manualIndex + 1);
  return {
    state: {
      ...state,
      currentId: targetId,
      manualQueue: remainingManual,
      history: pushHistory(state.history, state.currentId),
    },
    targetId,
  };
}

export function jumpToUpcomingSourceItem(
  state: QueueState,
  upcomingIndex: number
): { state: QueueState; targetId: string | null } {
  const offset = Math.max(0, state.sourceIndex + 1);
  const absIndex = offset + upcomingIndex;
  if (absIndex < offset || absIndex >= state.sourceOrder.length) {
    return { state, targetId: null };
  }
  const targetId = state.sourceOrder[absIndex];
  return {
    state: {
      ...state,
      currentId: targetId,
      sourceIndex: absIndex,
      history: pushHistory(state.history, state.currentId),
    },
    targetId,
  };
}

export function serializeQueueForStorage(
  state: QueueState
): PersistedQueueSnapshot {
  return {
    currentId: state.currentId,
    manualQueue: [...state.manualQueue],
    sourceList: [...state.sourceList],
    sourceOrder: [...state.sourceOrder],
    sourceIndex: state.sourceIndex,
    sourceLabel: state.sourceLabel,
    smartRecommendedIds: [...state.smartRecommendedIds],
    isShuffle: state.isShuffle,
    repeatMode: state.repeatMode,
  };
}

export function hydrateQueueFromStorage(
  raw: Partial<PersistedQueueSnapshot> | null | undefined,
  availableIds: ReadonlySet<string>
): QueueState {
  const initial = createInitialQueueState();
  if (!raw || typeof raw !== 'object') return initial;

  const filterValid = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? arr.filter(
          (id): id is string => typeof id === 'string' && availableIds.has(id)
        )
      : [];

  const manualQueue = filterValid(raw.manualQueue);
  const sourceList = filterValid(raw.sourceList);
  const rawOrder = filterValid(raw.sourceOrder);
  const sourceOrder = rawOrder.length > 0 ? rawOrder : [...sourceList];

  const currentId =
    typeof raw.currentId === 'string' && availableIds.has(raw.currentId)
      ? raw.currentId
      : sourceOrder[0] ?? null;

  let sourceIndex =
    typeof raw.sourceIndex === 'number' && Number.isInteger(raw.sourceIndex)
      ? raw.sourceIndex
      : -1;

  if (currentId && sourceOrder.includes(currentId)) {
    sourceIndex = sourceOrder.indexOf(currentId);
  } else if (sourceIndex >= sourceOrder.length) {
    sourceIndex = sourceOrder.length - 1;
  }

  const repeatMode: RepeatMode =
    raw.repeatMode === 'all' || raw.repeatMode === 'one'
      ? raw.repeatMode
      : 'off';

  return {
    currentId,
    manualQueue,
    sourceList,
    sourceOrder,
    sourceIndex,
    sourceLabel:
      typeof raw.sourceLabel === 'string' && raw.sourceLabel.trim()
        ? raw.sourceLabel
        : 'Ana Sayfa',
    smartRecommendedIds: filterValid(raw.smartRecommendedIds),
    history: [],
    isShuffle: Boolean(raw.isShuffle),
    repeatMode,
  };
}
