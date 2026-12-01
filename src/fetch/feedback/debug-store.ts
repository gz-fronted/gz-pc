import type {
  DebugDrawerSnapshot,
  DebugFeedbackErrorItem,
  DebugFeedbackInput,
  DebugInfo,
} from './types';

type DebugDrawerListener = () => void;
type DebugDrawerHostId = symbol;
type ResolvedDebugFeedbackInput = Omit<DebugFeedbackInput, 'debug'> & {
  debug: DebugInfo;
};

const EMPTY_DEBUG_DRAWER_SNAPSHOT: DebugDrawerSnapshot = {
  activeHostId: undefined,
  errors: [],
  open: false,
  selectedErrorId: undefined,
};

let debugErrorSequence = 0;
let snapshot = EMPTY_DEBUG_DRAWER_SNAPSHOT;
const listeners = new Set<DebugDrawerListener>();
const drawerHosts = new Set<DebugDrawerHostId>();

const emitChange = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

const setSnapshot = (nextSnapshot: DebugDrawerSnapshot): void => {
  snapshot = nextSnapshot;
  emitChange();
};

export const subscribeDebugDrawer = (
  listener: DebugDrawerListener,
): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getDebugDrawerSnapshot = (): DebugDrawerSnapshot => snapshot;

export const getDebugDrawerServerSnapshot = (): DebugDrawerSnapshot =>
  EMPTY_DEBUG_DRAWER_SNAPSHOT;

export const registerDebugDrawerHost = (
  hostId: DebugDrawerHostId,
): (() => void) => {
  drawerHosts.add(hostId);
  if (snapshot.activeHostId === undefined) {
    setSnapshot({ ...snapshot, activeHostId: hostId });
  }

  return () => {
    drawerHosts.delete(hostId);
    if (snapshot.activeHostId !== hostId) {
      return;
    }

    const nextHost = drawerHosts.values().next();
    setSnapshot({
      ...snapshot,
      activeHostId: nextHost.done ? undefined : nextHost.value,
    });
  };
};

export const appendDebugError = (
  input: ResolvedDebugFeedbackInput,
): boolean => {
  if (snapshot.activeHostId === undefined) {
    return false;
  }

  debugErrorSequence += 1;
  const error: DebugFeedbackErrorItem = {
    ...input,
    id: `${Date.now()}-${debugErrorSequence}`,
  };
  setSnapshot({
    ...snapshot,
    errors: [error, ...snapshot.errors],
    open: true,
    selectedErrorId: error.id,
  });
  return true;
};

export const closeDebugDrawer = (): void => {
  if (snapshot.open) {
    setSnapshot({ ...snapshot, open: false });
  }
};

export const removeDebugError = (id: string): void => {
  const removedIndex = snapshot.errors.findIndex((error) => error.id === id);
  if (removedIndex === -1) {
    return;
  }

  const errors = snapshot.errors.filter((error) => error.id !== id);
  const selectedErrorId =
    snapshot.selectedErrorId === id
      ? (errors[removedIndex]?.id ?? errors[removedIndex - 1]?.id)
      : snapshot.selectedErrorId &&
          errors.some((error) => error.id === snapshot.selectedErrorId)
        ? snapshot.selectedErrorId
        : errors[0]?.id;

  setSnapshot({
    ...snapshot,
    errors,
    selectedErrorId,
  });
};

export const selectDebugError = (id: string): void => {
  if (
    snapshot.selectedErrorId === id ||
    !snapshot.errors.some((error) => error.id === id)
  ) {
    return;
  }

  setSnapshot({ ...snapshot, selectedErrorId: id });
};

export const clearDebugErrors = (): void => {
  if (snapshot.errors.length > 0) {
    setSnapshot({ ...snapshot, errors: [], selectedErrorId: undefined });
  }
};

export const resetDebugDrawerForTests = (): void => {
  drawerHosts.clear();
  debugErrorSequence = 0;
  snapshot = EMPTY_DEBUG_DRAWER_SNAPSHOT;
  emitChange();
};
