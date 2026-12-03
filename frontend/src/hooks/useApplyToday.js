// src/hooks/useApplyToday.js: "Apply today's jobs" (catch-up for days the cron runs were missed).
// The backend fetches fresh jobs and applies to the best matches up to the daily limit in the
// background (~30 min with the delays between applies); this hook starts it and polls progress.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

const POLL_MS = 4000;

export function useApplyToday({ onFinished } = {}) {
  const [run, setRun] = useState(null);
  const [error, setError] = useState(null);
  const [starting, setStarting] = useState(false);
  const finishedRef = useRef(onFinished);
  useEffect(() => { finishedRef.current = onFinished; });

  const fetchStatus = useCallback(async () => {
    try {
      const res = await api.get('/naukri/apply/today');
      return res.data.data ?? null;
    } catch {
      return undefined; // keep the last known state on a network blip
    }
  }, []);

  // Pick up a run already in progress (page reload while it was applying)
  useEffect(() => {
    fetchStatus().then((r) => { if (r) setRun(r); });
  }, [fetchStatus]);

  const running = run?.state === 'running';
  const lastDone = useRef(-1);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(async () => {
      const r = await fetchStatus();
      if (r === undefined) return;
      setRun(r);
      // Refresh the job lists as applications land, and once at the end
      if (r && (r.state !== 'running' || r.done !== lastDone.current)) {
        lastDone.current = r.done;
        finishedRef.current?.(r);
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [running, fetchStatus]);

  const start = useCallback(async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await api.post('/naukri/apply/today');
      setRun(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  }, []);

  const dismiss = useCallback(() => { setRun(null); setError(null); }, []);

  return { run, running, starting, error, start, dismiss };
}
