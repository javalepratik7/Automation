// src/hooks/useStoredJobs.js: the jobs saved in the database, grouped into tabs.
// Each job belongs to exactly ONE tab (the recommendation list it was first seen in), so
// the tab counts + Applied always add up to the number of jobs in the DB.
// refresh() fetches the given Naukri lists live (saving them to the DB), then reloads.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function useStoredJobs(clusters = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null, syncing: false, syncErrors: [] });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await api.get('/naukri/jobs/stored');
      setState((s) => ({ ...s, data: res.data.data, loading: false }));
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const clusterKey = clusters.join(',');
  /** Live-fetch every list from Naukri (one by one), then reload from the DB. */
  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, syncing: true, syncErrors: [] }));
    const syncErrors = [];
    for (const c of clusterKey.split(',').filter(Boolean)) {
      try {
        await api.get('/naukri/jobs/recommended', { params: c === 'RecoCID_recommended' ? {} : { cluster: c } });
      } catch (err) {
        syncErrors.push(`${c}: ${err.message}`);
      }
    }
    setState((s) => ({ ...s, syncing: false, syncErrors }));
    await load();
  }, [clusterKey, load]);

  /** Patch one job locally (after "not interested", apply, ...). */
  const updateJob = useCallback((job) => {
    setState((s) => (s.data
      ? { ...s, data: { ...s.data, jobs: s.data.jobs.map((j) => (j.job_id === job.job_id ? { ...j, ...job } : j)) } }
      : s));
  }, []);

  return { ...state, refresh, reload: load, updateJob };
}
