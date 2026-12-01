import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  appendDebugError,
  clearDebugErrors,
  closeDebugDrawer,
  getDebugDrawerSnapshot,
  registerDebugDrawerHost,
  removeDebugError,
  resetDebugDrawerForTests,
  selectDebugError,
} from '../../../src/fetch/feedback/debug-store';
import {
  getResponseDebugInfo,
  isDebugEnabled,
  reportDebugError,
} from '../../../src/fetch/feedback/report-debug-error';
import {
  DebugErrorDetails,
  copyDebugText,
  formatCompleteDebugResponse,
  formatDebugValue,
  getHttpMethodTagColor,
} from '../../../src/fetch/feedback/DebugErrorDrawer';

beforeEach(() => {
  resetDebugDrawerForTests();
  registerDebugDrawerHost(Symbol('debug-host'));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('debug feedback manager', () => {
  it('returns false without a mounted Debug Feedback host', () => {
    resetDebugDrawerForTests();
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });

    expect(reportDebugError({ debug: {}, message: '保存失败' })).toBe(false);
    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
  });

  it('returns false when debug is missing or the Debug switch is disabled', () => {
    vi.stubGlobal('window', {
      location: { search: '' },
      localStorage: { getItem: vi.fn(() => null) },
    });

    expect(reportDebugError({ debug: undefined, message: '保存失败' })).toBe(
      false,
    );
    expect(reportDebugError({ debug: {}, message: '保存失败' })).toBe(false);
    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
  });

  it('reports through the URL or localStorage Debug switch', () => {
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    expect(
      reportDebugError({ debug: { request: {} }, message: 'URL enabled' }),
    ).toBe(true);

    resetDebugDrawerForTests();
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', {
      location: { search: '' },
      localStorage: { getItem: vi.fn(() => '1') },
    });
    expect(
      reportDebugError({ debug: { request: {} }, message: 'storage enabled' }),
    ).toBe(true);
    expect(getDebugDrawerSnapshot().errors).toMatchObject([
      { message: 'storage enabled' },
    ]);
  });

  it('uses one active Drawer host when Debug Feedback providers are nested', () => {
    resetDebugDrawerForTests();
    const firstHost = Symbol('first-host');
    const secondHost = Symbol('second-host');
    const unregisterFirstHost = registerDebugDrawerHost(firstHost);
    const unregisterSecondHost = registerDebugDrawerHost(secondHost);
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });

    expect(getDebugDrawerSnapshot().activeHostId).toBe(firstHost);
    expect(
      reportDebugError({ debug: {}, message: 'only one Drawer receives this' }),
    ).toBe(true);
    expect(getDebugDrawerSnapshot().errors).toHaveLength(1);

    unregisterFirstHost();
    expect(getDebugDrawerSnapshot().activeHostId).toBe(secondHost);
    unregisterSecondHost();
  });

  it('keeps every error, puts the newest first, and selects it automatically', () => {
    appendDebugError({
      debug: { request: { id: 1 } },
      message: 'first',
      method: 'POST',
      url: '/batch',
    });
    appendDebugError({
      debug: { request: { id: 1 } },
      message: 'first',
      method: 'POST',
      url: '/batch',
    });

    const current = getDebugDrawerSnapshot();
    expect(current.open).toBe(true);
    expect(current.errors).toHaveLength(2);
    expect(current.errors[0]?.id).not.toBe(current.errors[1]?.id);
    expect(current.errors[0]?.message).toBe('first');
    expect(current.selectedErrorId).toBe(current.errors[0]?.id);
  });

  it('removes one error without affecting the others', () => {
    appendDebugError({ debug: {}, message: 'first' });
    appendDebugError({ debug: {}, message: 'second' });
    const firstId = getDebugDrawerSnapshot().errors[0]?.id;

    expect(firstId).toBeDefined();
    removeDebugError(firstId ?? '');

    expect(getDebugDrawerSnapshot().errors).toMatchObject([
      { message: 'first' },
    ]);
    expect(getDebugDrawerSnapshot().selectedErrorId).toBe(
      getDebugDrawerSnapshot().errors[0]?.id,
    );
  });

  it('selects an adjacent error when the current error is closed', () => {
    appendDebugError({ debug: {}, message: 'first' });
    appendDebugError({ debug: {}, message: 'second' });
    appendDebugError({ debug: {}, message: 'third' });

    const errors = getDebugDrawerSnapshot().errors;
    const secondId = errors.find((error) => error.message === 'second')?.id;
    const thirdId = errors.find((error) => error.message === 'third')?.id;
    const firstId = errors.find((error) => error.message === 'first')?.id;

    expect(secondId).toBeDefined();
    expect(thirdId).toBeDefined();
    expect(firstId).toBeDefined();
    selectDebugError(secondId ?? '');
    removeDebugError(secondId ?? '');

    expect(getDebugDrawerSnapshot().selectedErrorId).toBe(firstId);
    removeDebugError(thirdId ?? '');
    expect(getDebugDrawerSnapshot().selectedErrorId).toBe(firstId);
    removeDebugError(firstId ?? '');
    expect(getDebugDrawerSnapshot().selectedErrorId).toBeUndefined();
  });

  it('clears all errors', () => {
    appendDebugError({ debug: {}, message: 'first' });
    appendDebugError({ debug: {}, message: 'second' });

    clearDebugErrors();

    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(getDebugDrawerSnapshot().selectedErrorId).toBeUndefined();
  });

  it('keeps errors when closed and reopens for the next error', () => {
    appendDebugError({ debug: {}, message: 'first' });
    closeDebugDrawer();

    expect(getDebugDrawerSnapshot()).toMatchObject({
      open: false,
      errors: [{ message: 'first' }],
    });
    expect(typeof getDebugDrawerSnapshot().selectedErrorId).toBe('string');

    appendDebugError({ debug: {}, message: 'second' });

    expect(getDebugDrawerSnapshot()).toMatchObject({
      open: true,
      errors: [{ message: 'second' }, { message: 'first' }],
    });
    expect(typeof getDebugDrawerSnapshot().selectedErrorId).toBe('string');
  });

  it('accepts missing debug sections and formats values safely', () => {
    const debug = getResponseDebugInfo({ debug: {} });

    expect(debug).toEqual({});
    expect(formatDebugValue(debug?.request)).toBe('（无）');
    expect(formatDebugValue(debug?.stackTrace)).toBe('（无）');
    expect(formatDebugValue(debug?.mdc)).toBe('（无）');
    expect(formatDebugValue({ traceId: 'trace-1' })).toBe(
      '{\n  "traceId": "trace-1"\n}',
    );
    expect(formatDebugValue('line 1\nline 2')).toBe('line 1\nline 2');
  });

  it('renders tabs for exactly the fields of the selected debug record', () => {
    const html = renderToStaticMarkup(
      createElement(DebugErrorDetails, {
        error: {
          id: '1',
          message: '失败',
          debug: { attempts: 0, payload: false, mdc: {} },
        },
      }),
    );
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toContain('>attempts<');
    expect(html).toContain('>payload<');
    expect(html).toContain('>MDC<');
    expect(html).toContain('>0</pre>');
  });

  it('shows the empty state when the server sends an empty debug object', () => {
    const html = renderToStaticMarkup(
      createElement(DebugErrorDetails, {
        error: { id: '2', message: '失败', debug: {} },
      }),
    );
    expect(html).toContain('暂无调试字段');
    expect(html).not.toContain('role="tab"');
  });

  it('formats the complete response body for copying', () => {
    const responseData = {
      code: '40000',
      debug: { mdc: { traceId: 'trace-1' } },
      msg: '保存失败',
      traceId: 'trace-1',
    };

    const formattedResponse = formatCompleteDebugResponse({
      debug: { mdc: { traceId: 'trace-1' } },
      id: 'debug-1',
      message: '保存失败',
      method: 'POST',
      responseData,
      url: '/save',
    });

    expect(formattedResponse).toBeDefined();
    expect(JSON.parse(formattedResponse ?? '')).toEqual(responseData);
  });

  it('does not create complete-response text when the response is unavailable', () => {
    expect(
      formatCompleteDebugResponse({
        debug: { stackTrace: 'example.StackTrace' },
        id: 'debug-1',
        message: '保存失败',
      }),
    ).toBeUndefined();
  });

  it('maps HTTP methods to the shared semantic tag colors', () => {
    expect(getHttpMethodTagColor('get')).toBe('green');
    expect(getHttpMethodTagColor('POST')).toBe('gold');
    expect(getHttpMethodTagColor('put')).toBe('blue');
    expect(getHttpMethodTagColor('DELETE')).toBe('red');
    expect(getHttpMethodTagColor('patch')).toBe('purple');
    expect(getHttpMethodTagColor('OPTIONS')).toBeUndefined();
  });

  it('copies formatted debug content through the browser clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await expect(copyDebugText('{\n  "traceId": "trace-1"\n}')).resolves.toBe(
      true,
    );
    expect(writeText).toHaveBeenCalledWith('{\n  "traceId": "trace-1"\n}');
  });

  it('returns false when clipboard access and fallback are unavailable', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error('clipboard blocked')),
      },
    });
    vi.stubGlobal('document', undefined);

    await expect(copyDebugText('trace')).resolves.toBe(false);
  });

  it('falls back to a temporary textarea when Clipboard API is unavailable', async () => {
    const textarea = {
      focus: vi.fn(),
      select: vi.fn(),
      setAttribute: vi.fn(),
      style: {},
      value: '',
    };
    const body = {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    };
    const execCommand = vi.fn(() => true);
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('document', {
      body,
      createElement: vi.fn(() => textarea),
      execCommand,
    });

    await expect(copyDebugText('trace')).resolves.toBe(true);
    expect(textarea.value).toBe('trace');
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(body.removeChild).toHaveBeenCalledWith(textarea);
  });

  it('reads URL and localStorage independently and safely', () => {
    const urlEnabledWindow = {
      location: { search: '?showDebug=1' },
      get localStorage(): Storage {
        throw new Error('storage is blocked');
      },
    };
    vi.stubGlobal('window', urlEnabledWindow);
    expect(isDebugEnabled()).toBe(true);

    const storageEnabledWindow = {
      get location(): Location {
        throw new Error('location is unavailable');
      },
      localStorage: { getItem: () => '1' },
    };
    vi.stubGlobal('window', storageEnabledWindow);
    expect(isDebugEnabled()).toBe(true);

    vi.stubGlobal('window', undefined);
    expect(isDebugEnabled()).toBe(false);
  });
});
