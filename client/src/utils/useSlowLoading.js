import { useEffect, useState } from 'react';

export function useSlowLoading(isLoading, delayMs = 5000) {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setIsSlow(false);
      return undefined;
    }

    const timerId = setTimeout(() => {
      setIsSlow(true);
    }, delayMs);

    return () => clearTimeout(timerId);
  }, [isLoading, delayMs]);

  return isSlow;
}
