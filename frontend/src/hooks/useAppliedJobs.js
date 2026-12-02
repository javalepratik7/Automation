// src/hooks/useAppliedJobs.js: jobs the bot applied to (+ counts and Naukri quota).
// Cheap DB query, so it's always loaded (for the tab count) and refreshed on demand.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function useAppliedJobs() {
  const [state, setState] = useState({ data: null, loading: true, error: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await api.get('/naukri/applications/jobs');
      setState({ data: res.data.data, loading: false, error: null });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return { ...state, refresh: load };
}
