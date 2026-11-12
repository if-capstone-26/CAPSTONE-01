import { LoginThrottle } from './login-throttle.js';

describe('LoginThrottle', () => {
  it('blocks a key after five failures and clears it on reset', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 4; i++) throttle.fail('a@example.com');
    expect(throttle.isBlocked('a@example.com')).toBe(false);
    throttle.fail('a@example.com');
    expect(throttle.isBlocked('a@example.com')).toBe(true);
    expect(throttle.isBlocked('b@example.com')).toBe(false);
    throttle.reset('a@example.com');
    expect(throttle.isBlocked('a@example.com')).toBe(false);
  });

  it('forgets failures older than the window', () => {
    vi.useFakeTimers();
    const throttle = new LoginThrottle();
    for (let i = 0; i < 5; i++) throttle.fail('a@example.com');
    vi.advanceTimersByTime(15 * 60_000 + 1);
    expect(throttle.isBlocked('a@example.com')).toBe(false);
    vi.useRealTimers();
  });
});
