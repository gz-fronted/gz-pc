export interface DebugInfo {
  request?: unknown;
  stackTrace?: unknown;
  mdc?: unknown;
  [key: string]: unknown;
}

/**
 * `debug` is unknown at the integration boundary so Axios projects can pass
 * their service response directly. `reportDebugError` validates it at runtime.
 */
export interface DebugFeedbackInput {
  message: string;
  debug: unknown;
  responseData?: unknown;
  method?: string;
  url?: string;
}

export interface DebugFeedbackErrorItem extends Omit<
  DebugFeedbackInput,
  'debug'
> {
  debug: DebugInfo;
  id: string;
}

export interface DebugDrawerSnapshot {
  activeHostId: symbol | undefined;
  errors: readonly DebugFeedbackErrorItem[];
  open: boolean;
  selectedErrorId: string | undefined;
}
