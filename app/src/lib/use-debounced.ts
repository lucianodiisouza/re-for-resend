import { useEffect, useState } from 'react';

// The value once it has stopped changing for `ms`. Server searches wait for the user to stop typing,
// so a word costs one request instead of one per letter.
export function useDebounced<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}
