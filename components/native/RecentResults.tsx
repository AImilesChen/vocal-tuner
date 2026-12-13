'use client';

import { useEffect, useState } from 'react';

export function RecentResults() {
  const [count, setCount] = useState<number | null | undefined>();

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/_site/recent-results', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { count } = await response.json();
        if (!Number.isSafeInteger(count) || count < 0) throw new Error();
        setCount(count);
      })
      .catch(() => { if (!controller.signal.aborted) setCount(null); });
    return () => controller.abort();
  }, []);

  return <p aria-live="polite">Last 7 days: {count === undefined ? 'checking the result count…' : count === null ? 'result count unavailable.' : count === 0 ? 'no microphone pitch results recorded yet.' : `${count.toLocaleString('en')} microphone pitch ${count === 1 ? 'result' : 'results'} recorded.`}</p>;
}
