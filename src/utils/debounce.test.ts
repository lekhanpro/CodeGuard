/**
 * Tests for debounce utility functions
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { debounce, debounceAsync } from './debounce';

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should delay function execution', () => {
    const fn = vi.fn();
    const debouncedFn = debounce(fn, 500);

    debouncedFn();
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(499);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should reset delay on subsequent calls', () => {
    const fn = vi.fn();
    const debouncedFn = debounce(fn, 500);

    debouncedFn();
    vi.advanceTimersByTime(300);
    
    debouncedFn(); // Reset the timer
    vi.advanceTimersByTime(300);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should pass arguments to the debounced function', () => {
    const fn = vi.fn();
    const debouncedFn = debounce(fn, 500);

    debouncedFn('arg1', 'arg2');
    vi.advanceTimersByTime(500);

    expect(fn).toHaveBeenCalledWith('arg1', 'arg2');
  });

  it('should only execute once for multiple rapid calls', () => {
    const fn = vi.fn();
    const debouncedFn = debounce(fn, 500);

    debouncedFn();
    debouncedFn();
    debouncedFn();
    debouncedFn();

    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('debounceAsync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should delay async function execution', async () => {
    const fn = vi.fn(async () => Promise.resolve());
    const debouncedFn = debounceAsync(fn, 500);

    debouncedFn();
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    await vi.runAllTimersAsync();
    
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should reset delay on subsequent calls', async () => {
    const fn = vi.fn(async () => Promise.resolve());
    const debouncedFn = debounceAsync(fn, 500);

    debouncedFn();
    vi.advanceTimersByTime(300);
    
    debouncedFn(); // Reset the timer
    vi.advanceTimersByTime(300);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    await vi.runAllTimersAsync();
    
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should pass arguments to the debounced async function', async () => {
    const fn = vi.fn(async (a: string, b: string) => Promise.resolve());
    const debouncedFn = debounceAsync(fn, 500);

    debouncedFn('arg1', 'arg2');
    vi.advanceTimersByTime(500);
    await vi.runAllTimersAsync();

    expect(fn).toHaveBeenCalledWith('arg1', 'arg2');
  });

  it('should handle errors in async function', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('Test error');
    const fn = vi.fn(async () => Promise.reject(error));
    const debouncedFn = debounceAsync(fn, 500);

    debouncedFn();
    vi.advanceTimersByTime(500);
    await vi.runAllTimersAsync();

    expect(fn).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith('Error in debounced async function:', error);
    
    consoleErrorSpy.mockRestore();
  });
});
