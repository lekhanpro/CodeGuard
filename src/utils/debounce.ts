/**
 * Debounce utility for delaying function execution
 * 
 * Used to prevent analysis from triggering on every keystroke
 */

/**
 * Creates a debounced version of a function that delays execution
 * until after the specified delay has elapsed since the last call
 * 
 * @param fn - The function to debounce
 * @param delayMs - The delay in milliseconds
 * @returns A debounced version of the function
 */
export function debounce<T extends (...args: unknown[]) => void>(
  fn: T,
  delayMs: number
): (...args: Parameters<T>) => void {
  let timeoutId: NodeJS.Timeout | undefined;

  return function (this: unknown, ...args: Parameters<T>) {
    // Clear any existing timeout
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }

    // Set a new timeout
    timeoutId = setTimeout(() => {
      fn.apply(this, args);
      timeoutId = undefined;
    }, delayMs);
  };
}

/**
 * Creates a debounced version of an async function
 * 
 * @param fn - The async function to debounce
 * @param delayMs - The delay in milliseconds
 * @returns A debounced version of the async function
 */
export function debounceAsync<T extends unknown[]>(
  fn: (...args: T) => Promise<void>,
  delayMs: number
): (...args: T) => void {
  let timeoutId: NodeJS.Timeout | undefined;

  return function (this: unknown, ...args: T) {
    // Clear any existing timeout
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }

    // Set a new timeout
    timeoutId = setTimeout(() => {
      fn.apply(this, args).catch((error) => {
        console.error('Error in debounced async function:', error);
      });
      timeoutId = undefined;
    }, delayMs);
  };
}
