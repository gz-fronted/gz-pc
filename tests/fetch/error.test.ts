import { describe, expect, it } from 'vitest';

import { getResponseMessage } from '@gz-fronted/gz-pc/fetch';

describe('getResponseMessage', () => {
  it.each([
    [{ msg: '旧文案' }, '旧文案'],
    [{ message: '余额不足' }, '余额不足'],
    [{ msg: '旧文案', message: '新文案' }, '旧文案'],
    [{ msg: ' \t', message: '新文案' }, '新文案'],
    [{ msg: 0, message: '新文案' }, '新文案'],
    [{ msg: null, message: ' 原文 ' }, ' 原文 '],
    [{ message: false }, undefined],
    [{ msg: '', message: '  ' }, undefined],
    [null, undefined],
    ['error', undefined],
  ])('resolves %o to %o', (body, expected) => {
    expect(getResponseMessage(body)).toBe(expected);
  });
});
