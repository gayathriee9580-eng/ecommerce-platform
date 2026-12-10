import { useEffect, useState } from 'react';

/**
 * Returns a debounced copy of a value after delayMs milliseconds of inactivity.
 * @template T
 * @param {T} value
 * @param {number} [delayMs=350]
 * @returns {T}
 */
export function useDebounce(value, delayMs = 350) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debouncedValue;
}

export default useDebounce;
