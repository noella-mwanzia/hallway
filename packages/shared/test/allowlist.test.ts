import { describe, expect, it } from 'vitest';
import { defaultAllowlist, hostMatches, isAllowed, isPaymentUrl } from '../src';

describe('allowlist', () => {
  it.each([
    ['localhost', 'http://localhost:4100/x', true],
    ['localhost:4100', 'http://localhost:4100/x', true],
    ['localhost:4100', 'http://localhost:4101/x', false],
    ['example.com', 'https://example.com/', true],
    ['example.com', 'https://www.example.com/', false],
    ['*.example.com', 'https://www.example.com/', true],
    ['*.example.com', 'https://example.com/', false],
    ['*.example.com', 'https://evil-example.com/', false],
    ['example.com', 'https://example.com.evil.test/', false],
    ['example.com:443', 'https://example.com/', true],
  ])('%s vs %s → %s', (pattern, url, expected) => {
    expect(hostMatches(pattern, new URL(url))).toBe(expected);
  });

  it('allows in-browser schemes and refuses others', () => {
    expect(isAllowed(['localhost'], 'data:text/html,hi')).toBe(true);
    expect(isAllowed(['localhost'], 'about:blank')).toBe(true);
    expect(isAllowed(['localhost'], 'file:///etc/passwd')).toBe(false);
    expect(isAllowed(['localhost'], 'javascript:alert(1)')).toBe(false);
    expect(isAllowed(['localhost'], 'not a url')).toBe(false);
  });

  it('spots payment URLs', () => {
    expect(isPaymentUrl('http://localhost:4100/checkout')).toBe(true);
    expect(isPaymentUrl('http://localhost:4100/billing/plan')).toBe(true);
    expect(isPaymentUrl('https://checkout.stripe.com/c/pay/x')).toBe(true);
    expect(isPaymentUrl('http://localhost:4100/dashboard')).toBe(false);
    expect(isPaymentUrl('http://localhost:4100/paying-attention')).toBe(false);
  });

  it('derives a default allowlist from the start URL', () => {
    expect(defaultAllowlist('http://localhost:4100/signup')).toEqual([
      'localhost:4100',
      '127.0.0.1:4100',
    ]);
    expect(defaultAllowlist('https://app.example.com/')).toEqual(['app.example.com']);
  });
});
