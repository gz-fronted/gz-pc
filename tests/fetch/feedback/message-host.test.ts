import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  registerFeedbackHost,
  resetFeedbackMessageHostForTests,
  showFeedbackErrorMessage,
  showFeedbackSuccessMessage,
} from '../../../src/fetch/feedback/message-host';

const mocks = vi.hoisted(() => ({
  staticMessageError: vi.fn(),
  staticMessageSuccess: vi.fn(),
}));

vi.mock('gz-ui-web', () => ({
  message: {
    error: mocks.staticMessageError,
    success: mocks.staticMessageSuccess,
  },
}));

beforeEach(() => {
  mocks.staticMessageError.mockReset();
  mocks.staticMessageSuccess.mockReset();
  resetFeedbackMessageHostForTests();
});

describe('feedback manager', () => {
  it('uses the contextual host when one is registered', () => {
    const showErrorMessage = vi.fn();
    registerFeedbackHost(Symbol('host'), { showErrorMessage });

    showFeedbackErrorMessage('请求失败');

    expect(showErrorMessage).toHaveBeenCalledWith('请求失败');
    expect(mocks.staticMessageError).not.toHaveBeenCalled();
  });

  it('falls back to the static message for projects without a provider', () => {
    showFeedbackErrorMessage('网络异常');

    expect(mocks.staticMessageError).toHaveBeenCalledWith('网络异常');
  });

  it('uses the contextual host for success feedback', () => {
    const showSuccessMessage = vi.fn();
    registerFeedbackHost(Symbol('host'), {
      showErrorMessage: vi.fn(),
      showSuccessMessage,
    });

    showFeedbackSuccessMessage('已复制');

    expect(showSuccessMessage).toHaveBeenCalledWith('已复制');
    expect(mocks.staticMessageSuccess).not.toHaveBeenCalled();
  });

  it('falls back to the static success message without a provider', () => {
    showFeedbackSuccessMessage('已复制');

    expect(mocks.staticMessageSuccess).toHaveBeenCalledWith('已复制');
  });

  it('moves to the next host and restores fallback after hosts unmount', () => {
    const firstHost = vi.fn();
    const secondHost = vi.fn();
    const unregisterFirst = registerFeedbackHost(Symbol('first'), {
      showErrorMessage: firstHost,
    });
    const unregisterSecond = registerFeedbackHost(Symbol('second'), {
      showErrorMessage: secondHost,
    });

    showFeedbackErrorMessage('first');
    unregisterFirst();
    showFeedbackErrorMessage('second');
    unregisterSecond();
    showFeedbackErrorMessage('fallback');

    expect(firstHost).toHaveBeenCalledWith('first');
    expect(secondHost).toHaveBeenCalledWith('second');
    expect(mocks.staticMessageError).toHaveBeenCalledWith('fallback');
  });
});
