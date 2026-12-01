import { appendDebugError } from './debug-store';
import type { DebugFeedbackInput, DebugInfo } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const getDebugInfo = (value: unknown): DebugInfo | undefined =>
  isRecord(value) ? value : undefined;

export const getResponseDebugInfo = (
  responseData: unknown,
): DebugInfo | undefined =>
  isRecord(responseData) ? getDebugInfo(responseData.debug) : undefined;

export const isDebugEnabled = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    if (new URLSearchParams(window.location.search).get('showDebug') === '1') {
      return true;
    }
  } catch {
    // Continue with the independent localStorage switch.
  }

  try {
    return window.localStorage.getItem('showDebug') === '1';
  } catch {
    return false;
  }
};

export const reportDebugError = (input: DebugFeedbackInput): boolean => {
  const debug = getDebugInfo(input.debug);
  if (debug === undefined || !isDebugEnabled()) {
    return false;
  }

  return appendDebugError({ ...input, debug });
};
