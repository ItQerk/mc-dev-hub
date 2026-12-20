import { describe, expect, it } from 'vitest';
import { classifyUpdateError } from '../src/main/updateErrors';

describe('update error classification', () => {
  it('recognizes being offline', () => {
    for (const m of ['getaddrinfo ENOTFOUND github.com', 'net::ERR_INTERNET_DISCONNECTED', 'connect ETIMEDOUT 140.82.0.1:443', 'socket hang up']) expect(classifyUpdateError(m)).toBe('offline');
  });

  it('recognizes a missing release and rate limiting', () => {
    expect(classifyUpdateError('HttpError: 404 Not Found')).toBe('no-release');
    expect(classifyUpdateError('Cannot find latest.yml in the latest release artifacts')).toBe('no-release');
    expect(classifyUpdateError('HttpError: 403 rate limit exceeded')).toBe('rate-limit');
  });

  it('leaves anything else alone', () => {
    expect(classifyUpdateError('something unexpected')).toBe('other');
  });
});
