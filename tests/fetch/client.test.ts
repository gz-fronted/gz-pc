import axios, {
  AxiosError,
  AxiosHeaders,
  CanceledError,
  type AxiosRequestConfig,
  type CreateAxiosDefaults,
} from 'axios';
import type * as AxiosModule from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  configureGzFetch,
  createGzFetch,
  gzFetch,
  GzFetchError,
  type GzFetchMiddleware,
  type GzRequestHeaders,
} from '@gz-fronted/gz-pc/fetch';
import {
  getDebugDrawerSnapshot,
  registerDebugDrawerHost,
  resetDebugDrawerForTests,
} from '../../src/fetch/feedback/debug-store';
import {
  getUnauthorizedSnapshot,
  resetUnauthorizedManagerForTests,
} from '../../src/fetch/unauthorized';

const mocks = vi.hoisted(() => ({
  request: vi.fn<(config: AxiosRequestConfig) => Promise<MockResponse>>(),
  create: vi.fn<(config?: CreateAxiosDefaults) => MockAxiosInstance>(),
  messageError: vi.fn(),
}));

interface MockResponse {
  data: unknown;
  status: number;
  headers: Record<string, string>;
}

interface MockAxiosInstance {
  request: typeof mocks.request;
}

vi.mock('gz-ui-web', () => ({
  message: {
    error: mocks.messageError,
  },
}));

vi.mock('axios', async () => {
  const actual = await vi.importActual<typeof AxiosModule>('axios');

  return {
    ...actual,
    default: {
      ...actual.default,
      create: mocks.create,
    },
  };
});

function requestHeadersAt(index: number): AxiosHeaders {
  const headers = mocks.request.mock.calls[index]?.[0].headers;
  return AxiosHeaders.from(headers as GzRequestHeaders | undefined);
}

function responseError(status: number, data: unknown): AxiosError {
  return new AxiosError(
    `HTTP ${status}`,
    AxiosError.ERR_BAD_RESPONSE,
    undefined,
    undefined,
    {
      data,
      status,
      statusText: String(status),
      headers: {},
      config: { headers: new AxiosHeaders() },
    },
  );
}

beforeEach(() => {
  mocks.request.mockReset();
  mocks.create.mockReset();
  mocks.messageError.mockReset();
  mocks.create.mockReturnValue({ request: mocks.request });
  resetDebugDrawerForTests();
  resetUnauthorizedManagerForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createGzFetch', () => {
  it('rejects clearly when the default gzFetch is not configured', async () => {
    await expect(
      gzFetch({ url: '/before-configure', method: 'GET' }),
    ).rejects.toThrow(
      'gzFetch 尚未配置，请先在应用初始化时调用 configureGzFetch。',
    );
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('uses the default client after configureGzFetch', async () => {
    mocks.request.mockResolvedValue({
      data: { ready: true },
      status: 200,
      headers: {},
    });
    configureGzFetch({ baseURL: '/api' });

    const result = await gzFetch<{ ready: boolean }>({
      url: '/status',
      method: 'GET',
    });

    expect(result).toEqual({ ready: true });
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ baseURL: '/api' }),
    );
  });

  it('replaces the default client when configured again', async () => {
    const oldGetToken = vi.fn(() => 'old-token');
    const latestGetToken = vi.fn(() => 'latest-token');
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });

    configureGzFetch({ baseURL: '/old', getToken: oldGetToken });
    configureGzFetch({ baseURL: '/latest', getToken: latestGetToken });
    await gzFetch({ url: '/resource', method: 'GET' });

    expect(mocks.create.mock.calls.map(([config]) => config?.baseURL)).toEqual([
      '/old',
      '/latest',
    ]);
    expect(oldGetToken).not.toHaveBeenCalled();
    expect(latestGetToken).toHaveBeenCalledOnce();
    expect(requestHeadersAt(0).get('Authorization')).toBe(
      'Bearer latest-token',
    );
  });

  it('dynamically reads the default client token before every request', async () => {
    const getToken = vi
      .fn<() => string>()
      .mockReturnValueOnce('token-1')
      .mockReturnValueOnce('token-2');
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    configureGzFetch({ getToken });

    await gzFetch({ url: '/first', method: 'GET' });
    await gzFetch({ url: '/second', method: 'GET' });

    expect(getToken).toHaveBeenCalledTimes(2);
    expect(requestHeadersAt(0).get('Authorization')).toBe('Bearer token-1');
    expect(requestHeadersAt(1).get('Authorization')).toBe('Bearer token-2');
  });

  it('shares the same middleware and request core with createGzFetch', async () => {
    const urls: string[] = [];
    const middleware: GzFetchMiddleware = {
      onRequest(config) {
        urls.push(config.url);
        return config;
      },
    };
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });

    configureGzFetch({ middlewares: [middleware] });
    const independentClient = createGzFetch({ middlewares: [middleware] });
    await gzFetch({ url: '/default', method: 'GET' });
    await independentClient({ url: '/independent', method: 'GET' });

    expect(urls).toEqual(['/default', '/independent']);
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });

  it('configures Axios so every HTTP 2xx status is successful', () => {
    createGzFetch();

    const validateStatus = mocks.create.mock.calls[0]?.[0]?.validateStatus;
    for (const status of [200, 201, 202, 204, 206, 299]) {
      expect(validateStatus?.(status)).toBe(true);
    }
    for (const status of [199, 300, 400, 500]) {
      expect(validateStatus?.(status)).toBe(false);
    }
  });

  it('supports an instance-level custom validateStatus', () => {
    const validateStatus = vi.fn((status: number) => status === 304);

    createGzFetch({ validateStatus });

    expect(mocks.create.mock.calls[0]?.[0]?.validateStatus).toBe(
      validateStatus,
    );
  });

  it.each([200, 201, 202, 204, 206])(
    'returns the complete response.data unchanged for HTTP %s',
    async (status) => {
      const body = {
        code: 200,
        data: { orderId: '1001' },
        message: '成功',
      };
      mocks.request.mockResolvedValue({ data: body, status, headers: {} });

      const result = await createGzFetch()<typeof body>({
        url: '/order',
        method: 'GET',
      });

      expect(result).toBe(body);
      expect(result).toEqual({
        code: 200,
        data: { orderId: '1001' },
        message: '成功',
      });
    },
  );

  it('maps params to query for GET and to body for POST', async () => {
    interface CreateUserParams {
      name: string;
    }

    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const gzFetch = createGzFetch();
    const getParams = { userId: 'user-1' };
    const postParams: CreateUserParams = { name: 'Alice' };

    await gzFetch<string>({
      url: '/user/detail',
      method: 'GET',
      params: getParams,
    });
    await gzFetch<string, CreateUserParams>({
      url: '/user/create',
      method: 'POST',
      params: postParams,
    });

    expect(mocks.request.mock.calls[0]?.[0]).toMatchObject({
      url: '/user/detail',
      method: 'GET',
      params: getParams,
    });
    expect(mocks.request.mock.calls[0]?.[0].data).toBeUndefined();
    expect(mocks.request.mock.calls[1]?.[0]).toMatchObject({
      url: '/user/create',
      method: 'POST',
      data: postParams,
    });
    expect(mocks.request.mock.calls[1]?.[0].params).toBeUndefined();
  });

  it('maps params to body for DELETE by default and for PUT', async () => {
    const deleteParams = { ids: [1, 2, 3] };
    const putParams = { name: 'Alice' };
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const client = createGzFetch();

    await client({
      url: '/users/batch-delete',
      method: 'DELETE',
      params: deleteParams,
    });
    await client({
      url: '/user',
      method: 'PUT',
      params: putParams,
    });

    expect(mocks.request.mock.calls[0]?.[0]).toMatchObject({
      url: '/users/batch-delete',
      method: 'DELETE',
      data: deleteParams,
    });
    expect(mocks.request.mock.calls[0]?.[0].params).toBeUndefined();
    expect(mocks.request.mock.calls[0]?.[0]).not.toHaveProperty('paramsInUrl');
    expect(mocks.request.mock.calls[1]?.[0]).toMatchObject({
      method: 'PUT',
      data: putParams,
    });
    expect(mocks.request.mock.calls[1]?.[0].params).toBeUndefined();
  });

  it('maps DELETE params only to query when paramsInUrl is true', async () => {
    const deleteParams = { id: 1, type: 'A' };
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const client = createGzFetch();

    await client({
      url: '/resource',
      method: 'DELETE',
      params: deleteParams,
      paramsInUrl: true,
    });

    expect(mocks.request.mock.calls[0]?.[0]).toMatchObject({
      url: '/resource',
      method: 'DELETE',
      params: deleteParams,
    });
    expect(mocks.request.mock.calls[0]?.[0].data).toBeUndefined();
    expect(mocks.request.mock.calls[0]?.[0]).not.toHaveProperty('paramsInUrl');
  });

  it('ignores paramsInUrl for methods other than DELETE', async () => {
    const postParams = { name: 'Alice' };
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const client = createGzFetch();

    await client({
      url: '/resource',
      method: 'POST',
      params: postParams,
      paramsInUrl: true,
    });

    expect(mocks.request.mock.calls[0]?.[0]).toMatchObject({
      url: '/resource',
      method: 'POST',
      data: postParams,
    });
    expect(mocks.request.mock.calls[0]?.[0].params).toBeUndefined();
    expect(mocks.request.mock.calls[0]?.[0]).not.toHaveProperty('paramsInUrl');
  });

  it('passes JSON, FormData, URLSearchParams and Blob request bodies unchanged', async () => {
    const formData = new FormData();
    formData.set('name', 'Alice');
    const requestBodies: unknown[] = [
      { name: 'Alice' },
      formData,
      new URLSearchParams({ name: 'Alice' }),
      new Blob(['content'], { type: 'text/plain' }),
    ];
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const client = createGzFetch();

    for (const params of requestBodies) {
      await client({ url: '/body', method: 'POST', params });
    }

    requestBodies.forEach((body, index) => {
      expect(mocks.request.mock.calls[index]?.[0].data).toBe(body);
    });
  });

  it('forwards custom headers and withCredentials', async () => {
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });

    await createGzFetch()({
      url: '/cross-origin',
      method: 'POST',
      params: { id: '1001' },
      headers: { 'X-Request-Source': 'gz-pc' },
      withCredentials: true,
    });

    expect(requestHeadersAt(0).get('X-Request-Source')).toBe('gz-pc');
    expect(mocks.request.mock.calls[0]?.[0].withCredentials).toBe(true);
  });

  it.each([199, 300, 400, 500])(
    'classifies HTTP %s as an HTTP error and preserves context',
    async (status) => {
      const responseData = { status, reason: 'failed' };
      mocks.request.mockRejectedValue(responseError(status, responseData));

      await expect(
        createGzFetch()({ url: '/resource', method: 'GET' }),
      ).rejects.toMatchObject({
        type: 'HTTP_ERROR',
        status,
        responseData,
      });
    },
  );

  it('preserves the existing 401 behavior when unauthorized handling is disabled', async () => {
    mocks.request.mockRejectedValue(responseError(401, undefined));

    await expect(
      createGzFetch()({ url: '/protected', method: 'GET' }),
    ).rejects.toMatchObject({ type: 'HTTP_ERROR', status: 401 });

    expect(getUnauthorizedSnapshot().phase).toBe('idle');
    expect(mocks.messageError).toHaveBeenCalledOnce();
  });

  it('opens the shared modal state and suppresses the ordinary message when enabled', async () => {
    mocks.request.mockRejectedValue(responseError(401, undefined));

    await expect(
      createGzFetch({
        unauthorized: {
          enabled: true,
          loginUrl: '/sso/login',
          modalTitle: '会话已结束',
          modalMessage: '请重新完成身份认证。',
        },
      })({ url: '/protected', method: 'GET' }),
    ).rejects.toMatchObject({ type: 'HTTP_ERROR', status: 401 });

    expect(getUnauthorizedSnapshot()).toMatchObject({
      phase: 'open',
      options: {
        enabled: true,
        loginUrl: '/sso/login',
        modalTitle: '会话已结束',
        modalMessage: '请重新完成身份认证。',
      },
    });
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('shares one unauthorized flow across concurrent requests and clients', async () => {
    mocks.request.mockRejectedValue(responseError(401, undefined));
    const firstClient = createGzFetch({ unauthorized: { enabled: true } });
    const secondClient = createGzFetch({ unauthorized: { enabled: true } });

    const outcomes = await Promise.allSettled([
      firstClient({ url: '/first-a', method: 'GET' }),
      firstClient({ url: '/first-b', method: 'GET' }),
      secondClient({ url: '/second-a', method: 'GET' }),
      secondClient({ url: '/second-b', method: 'GET' }),
      secondClient({ url: '/second-c', method: 'GET' }),
    ]);

    expect(outcomes.every((outcome) => outcome.status === 'rejected')).toBe(
      true,
    );
    expect(getUnauthorizedSnapshot().phase).toBe('open');
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('prefers a valid legacy msg when both messages are present', async () => {
    const responseData = {
      msg: '保存失败',
      message: 'must not win',
      data: { detail: true },
    };
    mocks.request.mockRejectedValue(responseError(400, responseData));

    await expect(
      createGzFetch()({ url: '/save', method: 'POST' }),
    ).rejects.toMatchObject({
      type: 'HTTP_ERROR',
      message: '保存失败',
      responseData,
    });
    expect(mocks.messageError).toHaveBeenCalledOnce();
    expect(mocks.messageError).toHaveBeenCalledWith('保存失败');
  });

  it('shows debug feedback when the URL switch is enabled', async () => {
    const hostId = Symbol('debug-host');
    registerDebugDrawerHost(hostId);
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    const debug = {
      request: { method: 'POST', uri: '/save' },
      stackTrace: 'example.StackTrace',
      mdc: { traceId: 'trace-1' },
    };
    const responseData = {
      code: '50001',
      message: '数据库异常',
      traceId: 'trace-1',
      debug,
    };
    mocks.request.mockRejectedValue(responseError(500, responseData));

    await expect(
      createGzFetch()({ url: '/save', method: 'POST' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getDebugDrawerSnapshot()).toMatchObject({
      activeHostId: hostId,
      open: true,
      errors: [
        {
          debug,
          message: '数据库异常',
          method: 'POST',
          responseData,
          url: '/save',
        },
      ],
    });
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('falls back to the ordinary message when no debug drawer host exists', async () => {
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    mocks.request.mockRejectedValue(
      responseError(400, { msg: '保存失败', debug: { request: {} } }),
    );

    await expect(
      createGzFetch()({ url: '/save', method: 'POST' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).toHaveBeenCalledWith('保存失败');
  });

  it('shows debug feedback when the localStorage switch is enabled', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    const getItem = vi.fn((key: string) => (key === 'showDebug' ? '1' : null));
    vi.stubGlobal('window', {
      location: { search: '' },
      localStorage: { getItem },
    });
    mocks.request.mockRejectedValue(
      responseError(403, { msg: '删除失败', debug: { request: '{}' } }),
    );

    await expect(
      createGzFetch()({ url: '/delete', method: 'DELETE' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getItem).toHaveBeenCalledWith('showDebug');
    expect(getDebugDrawerSnapshot().errors).toHaveLength(1);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('keeps the ordinary message when debug exists but the switch is off', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', {
      location: { search: '' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    mocks.request.mockRejectedValue(
      responseError(400, { msg: '业务失败', debug: { mdc: {} } }),
    );

    await expect(
      createGzFetch()({ url: '/business', method: 'POST' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).toHaveBeenCalledWith('业务失败');
  });

  it('keeps the ordinary message when the switch is on but debug is absent', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    mocks.request.mockRejectedValue(responseError(400, { msg: '业务失败' }));

    await expect(
      createGzFetch()({ url: '/business', method: 'POST' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).toHaveBeenCalledWith('业务失败');
  });

  it('keeps 401 in the unauthorized flow even when debug is enabled', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    mocks.request.mockRejectedValue(
      responseError(401, { msg: '认证失效', debug: { stackTrace: 'secret' } }),
    );

    await expect(
      createGzFetch({ unauthorized: { enabled: true } })({
        url: '/protected',
        method: 'GET',
      }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getUnauthorizedSnapshot().phase).toBe('open');
    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('does not create debug feedback when showErrorMessage is false', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', {
      location: { search: '?showDebug=1' },
      localStorage: { getItem: vi.fn(() => null) },
    });
    mocks.request.mockRejectedValue(
      responseError(400, { msg: '静默失败', debug: {} }),
    );

    await expect(
      createGzFetch()({
        url: '/silent',
        method: 'GET',
        showErrorMessage: false,
      }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('returns a 2xx business response with debug to the caller', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', { location: { search: '?showDebug=1' } });
    const data = { code: '40001', message: '余额不足', debug: { balance: 0 } };
    mocks.request.mockResolvedValue({ data, status: 200, headers: {} });
    await expect(
      createGzFetch()({ url: '/order', method: 'GET' }),
    ).resolves.toBe(data);
    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('shows the new business message and preserves the complete HTTP error', async () => {
    const responseData = {
      code: '40001',
      message: '余额不足',
      traceId: 'trace-1',
      details: { accountId: 'A001', balance: 10 },
    };
    mocks.request.mockRejectedValue(responseError(400, responseData));
    await expect(
      createGzFetch()({ url: '/order', method: 'POST' }),
    ).rejects.toMatchObject({
      status: 400,
      message: '余额不足',
      responseData,
    });
    expect(mocks.messageError).toHaveBeenCalledOnce();
    expect(mocks.messageError).toHaveBeenCalledWith('余额不足');
  });

  it('uses ordinary feedback for a 2xx status rejected by custom validateStatus', async () => {
    registerDebugDrawerHost(Symbol('debug-host'));
    vi.stubGlobal('window', { location: { search: '?showDebug=1' } });
    mocks.request.mockRejectedValue(
      responseError(202, { message: '尚未完成', debug: { progress: 0 } }),
    );
    const client = createGzFetch({
      validateStatus: (status) => status === 200,
    });
    await expect(client({ url: '/job', method: 'GET' })).rejects.toMatchObject({
      status: 202,
      message: '尚未完成',
    });
    expect(getDebugDrawerSnapshot().errors).toHaveLength(0);
    expect(mocks.messageError).toHaveBeenCalledWith('尚未完成');
  });

  it('uses the default HTTP message when neither field has displayable text', async () => {
    mocks.request.mockRejectedValue(
      responseError(400, { msg: ' ', message: null }),
    );

    await expect(
      createGzFetch()({ url: '/bad', method: 'GET' }),
    ).rejects.toMatchObject({
      message: '请求失败，请稍后重试',
    });
  });

  it('shows errors by default and supports instance opt-out', async () => {
    mocks.request.mockRejectedValueOnce(responseError(500, undefined));
    await expect(
      createGzFetch()({ url: '/default', method: 'GET' }),
    ).rejects.toBeInstanceOf(GzFetchError);
    expect(mocks.messageError).toHaveBeenCalledOnce();

    mocks.request.mockRejectedValueOnce(responseError(500, undefined));
    await expect(
      createGzFetch({ showErrorMessage: false })({
        url: '/silent',
        method: 'GET',
      }),
    ).rejects.toBeInstanceOf(GzFetchError);
    expect(mocks.messageError).toHaveBeenCalledOnce();
  });

  it('lets request config override instance message config', async () => {
    const client = createGzFetch({ showErrorMessage: false });
    mocks.request.mockRejectedValue(responseError(500, undefined));

    await expect(
      client({
        url: '/loud',
        method: 'GET',
        showErrorMessage: true,
      }),
    ).rejects.toBeInstanceOf(GzFetchError);
    expect(mocks.messageError).toHaveBeenCalledOnce();

    mocks.messageError.mockClear();
    await expect(
      createGzFetch({ showErrorMessage: true })({
        url: '/silent',
        method: 'GET',
        showErrorMessage: false,
      }),
    ).rejects.toBeInstanceOf(GzFetchError);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('dynamically injects and formats a token before every request', async () => {
    const getToken = vi
      .fn<() => string>()
      .mockReturnValueOnce('token-1')
      .mockReturnValueOnce('token-2');
    mocks.request.mockResolvedValue({ data: null, status: 200, headers: {} });
    const client = createGzFetch({ getToken });

    await client({ url: '/first', method: 'GET' });
    await client({ url: '/second', method: 'GET' });

    expect(getToken).toHaveBeenCalledTimes(2);
    const firstHeaders = requestHeadersAt(0);
    const secondHeaders = requestHeadersAt(1);
    expect(firstHeaders.get('Authorization')).toBe('Bearer token-1');
    expect(secondHeaders.get('Authorization')).toBe('Bearer token-2');
  });

  it('supports custom auth formatting and skipAuth', async () => {
    const getToken = vi.fn(() => 'secret');
    mocks.request.mockResolvedValue({ data: null, status: 200, headers: {} });
    const client = createGzFetch({
      getToken,
      auth: {
        headerName: 'X-Token',
        formatToken: (token) => `Token ${token}`,
      },
    });

    await client({ url: '/private', method: 'GET' });
    await client({ url: '/public', method: 'GET', skipAuth: true });

    expect(requestHeadersAt(0).get('X-Token')).toBe('Token secret');
    expect(requestHeadersAt(1).has('X-Token')).toBe(false);
    expect(getToken).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'network',
      new AxiosError('network', AxiosError.ERR_NETWORK),
      'NETWORK_ERROR',
      '网络异常，请检查网络连接',
    ],
    [
      'timeout',
      new AxiosError('timeout', AxiosError.ECONNABORTED),
      'TIMEOUT_ERROR',
      '请求超时，请稍后重试',
    ],
    [
      'unknown',
      new Error('unexpected'),
      'UNKNOWN_ERROR',
      '请求失败，请稍后重试',
    ],
  ])('classifies %s errors', async (_name, error, type, errorMessage) => {
    mocks.request.mockRejectedValue(error);

    await expect(
      createGzFetch()({ url: '/error', method: 'GET' }),
    ).rejects.toMatchObject({
      type,
      message: errorMessage,
      originalError: error,
    });
  });

  it('classifies cancellation without displaying a message', async () => {
    const controller = new AbortController();
    controller.abort();
    mocks.request.mockRejectedValue(new CanceledError('aborted'));

    await expect(
      createGzFetch()({
        url: '/cancel',
        method: 'GET',
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({
      type: 'CANCELED_ERROR',
    });
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({ signal: controller.signal }),
    );
    expect(controller.signal.aborted).toBe(true);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('forwards standard AbortSignal and responseType', async () => {
    const controller = new AbortController();
    const blob = new Blob(['content']);
    mocks.request.mockResolvedValue({ data: blob, status: 200, headers: {} });

    const result = await createGzFetch()<Blob>({
      url: '/export',
      method: 'POST',
      params: { scope: 'all' },
      responseType: 'blob',
      signal: controller.signal,
    });

    expect(result).toBe(blob);
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({
        responseType: 'blob',
        signal: controller.signal,
      }),
    );
  });

  it('runs request and response middleware in registration order', async () => {
    const calls: string[] = [];
    const createMiddleware = (name: string): GzFetchMiddleware => ({
      onRequest(config) {
        calls.push(`request:${name}`);
        return config;
      },
      onResponse<T>(data: T) {
        calls.push(`response:${name}`);
        return data;
      },
    });
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });

    await createGzFetch({
      middlewares: [createMiddleware('one'), createMiddleware('two')],
    })({ url: '/ordered', method: 'GET' });

    expect(calls).toEqual([
      'request:one',
      'request:two',
      'response:one',
      'response:two',
    ]);
  });

  it('runs error middleware in registration order', async () => {
    const calls: string[] = [];
    const createMiddleware = (name: string): GzFetchMiddleware => ({
      onError() {
        calls.push(name);
      },
    });
    mocks.request.mockRejectedValue(responseError(500, undefined));

    await expect(
      createGzFetch({
        middlewares: [createMiddleware('one'), createMiddleware('two')],
      })({ url: '/ordered', method: 'GET' }),
    ).rejects.toBeInstanceOf(GzFetchError);

    expect(calls).toEqual(['one', 'two']);
  });

  it('routes compatibility methods through the same middleware and request core', async () => {
    const methods: string[] = [];
    mocks.request.mockResolvedValue({ data: 'ok', status: 200, headers: {} });
    const client = createGzFetch({
      middlewares: [
        {
          onRequest(config) {
            methods.push(config.method);
            return config;
          },
        },
      ],
    });

    await client({ url: '/resource', method: 'GET' });
    await client.get('/resource');
    await client.post('/resource', { name: 'new' });
    await client.put('/resource', { name: 'updated' });
    await client.delete('/resource');

    expect(mocks.request.mock.calls.map(([config]) => config.method)).toEqual([
      'GET',
      'GET',
      'POST',
      'PUT',
      'DELETE',
    ]);
    expect(methods).toEqual(['GET', 'GET', 'POST', 'PUT', 'DELETE']);
  });

  it('uses the real Axios error guards', () => {
    expect(axios.isAxiosError(new AxiosError())).toBe(true);
  });
});
