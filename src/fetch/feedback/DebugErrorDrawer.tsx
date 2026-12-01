import { Button, Drawer, Tabs, Tag, Tooltip } from 'gz-ui-web';
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type FC,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';

import {
  clearDebugErrors,
  closeDebugDrawer,
  getDebugDrawerServerSnapshot,
  getDebugDrawerSnapshot,
  registerDebugDrawerHost,
  removeDebugError,
  selectDebugError,
  subscribeDebugDrawer,
} from './debug-store';
import {
  showFeedbackErrorMessage,
  showFeedbackSuccessMessage,
} from './message-host';
import type { DebugFeedbackErrorItem } from './types';

const EMPTY_DEBUG_VALUE = '（无）';

export const formatDebugValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }
  if (value === undefined || value === null) {
    return EMPTY_DEBUG_VALUE;
  }

  try {
    const serialized = JSON.stringify(value, null, 2);
    return serialized ?? '（无法序列化）';
  } catch {
    return '（无法序列化）';
  }
};

export const formatCompleteDebugResponse = (
  error: DebugFeedbackErrorItem,
): string | undefined =>
  error.responseData === undefined
    ? undefined
    : formatDebugValue(error.responseData);

export const copyDebugText = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to the legacy document command below.
  }

  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof document.execCommand !== 'function'
  ) {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  let copied = false;
  try {
    textarea.focus();
    textarea.select();
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }

  return copied;
};

const codeBlockStyle = {
  background: 'var(--gz-color-bg-field, rgba(127, 127, 127, 0.08))',
  border: '0',
  borderRadius: 6,
  boxSizing: 'border-box',
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  lineHeight: 1.5,
  margin: 0,
  minHeight: 0,
  overflow: 'auto',
  overflowWrap: 'anywhere',
  padding: 16,
  whiteSpace: 'pre-wrap',
} as const;

const methodTagColors = {
  DELETE: 'red',
  GET: 'green',
  PATCH: 'purple',
  POST: 'gold',
  PUT: 'blue',
} as const;

export const getHttpMethodTagColor = (
  method: string | undefined,
): (typeof methodTagColors)[keyof typeof methodTagColors] | undefined => {
  const normalizedMethod = method?.toUpperCase();
  return normalizedMethod === undefined
    ? undefined
    : methodTagColors[normalizedMethod as keyof typeof methodTagColors];
};

const HttpMethodTag: FC<{ method?: string | undefined }> = ({ method }) => {
  const normalizedMethod = method?.toUpperCase() ?? '--';
  const color = getHttpMethodTagColor(method);

  return color ? (
    <Tag color={color}>{normalizedMethod}</Tag>
  ) : (
    <Tag>{normalizedMethod}</Tag>
  );
};

const DebugCodeBlock: FC<{
  onCopy: () => void;
  value: unknown;
}> = ({ onCopy, value }) => {
  const canCopy = value !== undefined && value !== null;

  return (
    <div
      style={{
        height: '100%',
        minHeight: 0,
        overflow: 'auto',
        position: 'relative',
      }}
    >
      {canCopy ? (
        <Tooltip title='复制'>
          <Button
            aria-label='复制'
            size='middle'
            style={{
              paddingInline: 12,
              position: 'absolute',
              right: 8,
              top: 8,
              zIndex: 1,
            }}
            type='primary'
            onClick={onCopy}
          >
            复制
          </Button>
        </Tooltip>
      ) : null}
      <pre
        style={{
          ...codeBlockStyle,
          paddingRight: canCopy ? 88 : codeBlockStyle.padding,
        }}
      >
        {formatDebugValue(value)}
      </pre>
    </div>
  );
};

const DebugErrorListItem: FC<{
  error: DebugFeedbackErrorItem;
  index: number;
  selected: boolean;
  total: number;
}> = ({ error, index, selected, total }) => {
  const handleRemove = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    removeDebugError(error.id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectDebugError(error.id);
    }
  };

  return (
    <div
      aria-selected={selected}
      role='button'
      tabIndex={0}
      title={error.url}
      onClick={() => selectDebugError(error.id)}
      onKeyDown={handleKeyDown}
      style={{
        background: selected
          ? 'var(--gz-color-bg-field, rgba(127, 127, 127, 0.12))'
          : 'transparent',
        borderRadius: 6,
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        margin: '0 8px',
        minWidth: 0,
        padding: '10px 8px',
        position: 'relative',
      }}
    >
      <span
        aria-hidden='true'
        style={{
          background: selected
            ? 'var(--gz-color-primary, var(--gz-color-primary-border, rgba(127, 127, 127, 0.24)))'
            : 'transparent',
          borderRadius: 2,
          bottom: 8,
          left: 0,
          pointerEvents: 'none',
          position: 'absolute',
          top: 8,
          width: 3,
        }}
      />
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          gap: 8,
          minWidth: 0,
        }}
      >
        <span
          style={{ color: 'var(--gz-color-text-secondary)', flex: '0 0 auto' }}
        >
          #{total - index}
        </span>
        <span style={{ flex: '0 0 58px', minWidth: 58 }}>
          <HttpMethodTag method={error.method} />
        </span>
        <span
          style={{
            display: 'block',
            flex: '1 1 auto',
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          <Tooltip title={error.url ?? '--'}>
            <code
              style={{
                color: 'var(--gz-color-text-secondary)',
                direction: 'rtl',
                display: 'block',
                minWidth: 0,
                overflow: 'hidden',
                textAlign: 'left',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {error.url ?? '--'}
            </code>
          </Tooltip>
        </span>
        <span style={{ flex: '0 0 24px', width: 24 }}>
          <Tooltip title='关闭此条'>
            <Button
              aria-label='关闭此条'
              size='small'
              style={{ padding: 0, width: 24 }}
              type='text'
              onClick={handleRemove}
            >
              ×
            </Button>
          </Tooltip>
        </span>
      </div>
      <div
        style={{
          display: '-webkit-box',
          overflow: 'hidden',
          overflowWrap: 'anywhere',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: 2,
        }}
      >
        {error.message}
      </div>
    </div>
  );
};

const debugTabLabels = new Map([
  ['request', 'Request'],
  ['stackTrace', 'Stack Trace'],
  ['mdc', 'MDC'],
]);

export const DebugErrorDetails: FC<{ error: DebugFeedbackErrorItem }> = ({
  error,
}) => {
  const sections = Object.entries(error.debug);
  const handleCopy = async (value: unknown): Promise<void> => {
    if (value === undefined || value === null) {
      return;
    }

    const copied = await copyDebugText(formatDebugValue(value));
    if (copied) {
      showFeedbackSuccessMessage('已复制');
      return;
    }

    showFeedbackErrorMessage('复制失败');
  };
  const handleCopyCompleteResponse = async (): Promise<void> => {
    const responseText = formatCompleteDebugResponse(error);
    if (responseText === undefined) {
      return;
    }

    const copied = await copyDebugText(responseText);
    if (copied) {
      showFeedbackSuccessMessage('完整响应信息已复制');
      return;
    }

    showFeedbackErrorMessage('复制失败');
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        minWidth: 0,
      }}
    >
      <div style={{ flex: '0 0 auto', marginBottom: 16, minWidth: 0 }}>
        <div
          style={{
            alignItems: 'flex-start',
            display: 'flex',
            gap: 8,
            minWidth: 0,
          }}
        >
          <strong
            style={{
              display: 'block',
              flex: '1 1 auto',
              fontSize: 16,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {error.message}
          </strong>
          {error.responseData === undefined ? null : (
            <Tooltip title='复制完整响应信息'>
              <Button
                aria-label='复制完整响应信息'
                size='middle'
                style={{ flex: '0 0 auto', paddingInline: 12 }}
                type='primary'
                onClick={() => {
                  void handleCopyCompleteResponse();
                }}
              >
                复制完整响应
              </Button>
            </Tooltip>
          )}
        </div>
        <div
          style={{
            alignItems: 'center',
            display: 'flex',
            gap: 8,
            marginTop: 8,
            minWidth: 0,
          }}
        >
          <HttpMethodTag method={error.method} />
          <code
            style={{
              color: 'var(--gz-color-text-secondary)',
              display: 'block',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={error.url ?? '--'}
          >
            {error.url ?? '--'}
          </code>
        </div>
      </div>
      {sections.length === 0 ? (
        <span>暂无调试字段</span>
      ) : (
        <Tabs
          items={sections.map(([key, value]) => ({
            key: `debug-${key}`,
            label: debugTabLabels.get(key) ?? (key || '（空字段名）'),
            children: (
              <DebugCodeBlock
                value={value}
                onCopy={() => void handleCopy(value)}
              />
            ),
          }))}
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
          }}
        />
      )}
    </div>
  );
};

const DebugErrorDrawer: FC = () => {
  const hostIdRef = useRef<symbol | undefined>(undefined);
  hostIdRef.current ??= Symbol('gz-debug-feedback-drawer-host');
  const hostId = hostIdRef.current;
  const snapshot = useSyncExternalStore(
    subscribeDebugDrawer,
    getDebugDrawerSnapshot,
    getDebugDrawerServerSnapshot,
  );

  useEffect(() => registerDebugDrawerHost(hostId), [hostId]);

  if (snapshot.activeHostId !== hostId) {
    return null;
  }

  const selectedError =
    snapshot.errors.find((error) => error.id === snapshot.selectedErrorId) ??
    snapshot.errors[0];

  return (
    <Drawer
      open={snapshot.open}
      placement='right'
      styles={{ body: { overflow: 'hidden', padding: 0 } }}
      title={`Debug Error (${snapshot.errors.length})`}
      extra={
        <Button
          disabled={snapshot.errors.length === 0}
          size='middle'
          style={{ paddingInline: 12 }}
          type='default'
          onClick={clearDebugErrors}
        >
          清空记录
        </Button>
      }
      width='min(calc(100vw - 32px), clamp(720px, 80vw, 1120px))'
      onClose={closeDebugDrawer}
    >
      <div
        style={{
          display: 'flex',
          height: '100%',
          minHeight: 0,
          minWidth: 0,
        }}
      >
        <aside
          aria-label='Debug Error 列表'
          style={{
            borderRight:
              '1px solid var(--gz-color-border, rgba(127, 127, 127, 0.24))',
            flex: '0 1 clamp(220px, 24vw, 320px)',
            minHeight: 0,
            overflowY: 'auto',
            padding: '6px 0',
            width: 'clamp(220px, 24vw, 320px)',
          }}
        >
          {snapshot.errors.length > 0 ? (
            snapshot.errors.map((error, index) => (
              <DebugErrorListItem
                error={error}
                index={index}
                key={error.id}
                selected={error.id === selectedError?.id}
                total={snapshot.errors.length}
              />
            ))
          ) : (
            <div
              style={{
                color: 'var(--gz-color-text-secondary)',
                padding: 16,
                textAlign: 'center',
              }}
            >
              暂无 Debug Error
            </div>
          )}
        </aside>
        <main
          aria-label='Debug Error 详情'
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
            padding: 20,
          }}
        >
          {selectedError ? (
            <DebugErrorDetails error={selectedError} key={selectedError.id} />
          ) : (
            <div style={{ color: 'var(--gz-color-text-secondary)' }}>
              暂无 Debug Error
            </div>
          )}
        </main>
      </div>
    </Drawer>
  );
};

DebugErrorDrawer.displayName = 'DebugErrorDrawer';

export default DebugErrorDrawer;
