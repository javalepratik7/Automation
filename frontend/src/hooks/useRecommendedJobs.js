// src/hooks/useRecommendedJobs.js: live-fetches one Naukri recommendation cluster.
// Each tab's result is cached for the session, so switching tabs back is instant;
// refresh() forces a new fetch for the current tab.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

export function useRecommendedJobs(cluster) {
  const cache = useRef(new Map()); // cluster -> { jobs, clusters, fetchedAt }
  const [state, setState] = useState({ data: null, loading: true, error: null });

  const load = useCallback(async (force = false) => {
    const hit = cache.current.get(cluster);
    if (hit && !force) {
      setState({ data: hit, loading: false, error: null });
      return;
    }
    setState((s) => ({ data: force ? s.data : null, loading: true, error: null }));
    try {
      const res = await api.get('/naukri/jobs/recommended', {
        // the default cluster is requested as `clusterId: null`, like naukri.com does
        params: cluster === 'RecoCID_recommended' ? {} : { cluster },
      });
      const data = { ...res.data.data, fetchedAt: new Date() };
      cache.current.set(cluster, data);
      setState({ data, loading: false, error: null });
    } catch (err) {
      setState((s) => ({ data: force ? s.data : null, loading: false, error: err.message }));
    }
  }, [cluster]);

  useEffect(() => { load(); }, [load]);

  /** Patch one job in every cached tab (after "not interested" etc.). */
  const updateJob = useCallback((job) => {
    for (const [key, value] of cache.current) {
      cache.current.set(key, { ...value, jobs: value.jobs.map((j) => (j.job_id === job.job_id ? job : j)) });
    }
    setState((s) => (s.data ? { ...s, data: cache.current.get(cluster) } : s));
  }, [cluster]);

  return { ...state, refresh: () => load(true), updateJob };
}
