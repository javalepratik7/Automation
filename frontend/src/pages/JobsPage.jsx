// src/pages/JobsPage.jsx: recommended jobs in tabs (one per Naukri cluster) plus an
// "Applied" tab with everything the bot applied to. Search, filters, sort, details modal.
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { JobCard } from '../components/jobs/JobCard.jsx';
import { JobModal } from '../components/jobs/JobModal.jsx';
import { QuotaBar } from '../components/jobs/QuotaBar.jsx';
import { useStoredJobs } from '../hooks/useStoredJobs.js';
import { useAppliedJobs } from '../hooks/useAppliedJobs.js';
import { useApplyToday } from '../hooks/useApplyToday.js';
import { daysSince, isEasyApply, relativeTime } from '../utils/format.js';

const RECO_TABS = [
  { id: 'RecoCID_recommended', label: 'Handpicked for you' },
  { id: 'apply', label: 'From your applies' },
  { id: 'preference', label: 'Preferences' },
  { id: 'similar_jobs', label: 'Similar jobs' },
];
const APPLIED = 'applied';
// Jobs that only apply on the company's own website (the bot can't apply to them), from every list
const COMPANY = 'company';
const isCompanySite = (j) => !!j.is_company_apply;

const FILTERS = [
  { id: 'easy', label: 'Easy apply', icon: 'bolt', test: isEasyApply },
  { id: 'recent', label: 'Last 3 days', icon: 'clock', test: (j) => daysSince(j.posted_at) <= 3 },
  { id: 'rated', label: 'Rated 3.5+', icon: 'star', test: (j) => Number(j.company_rating) >= 3.5 },
  { id: 'strong', label: 'Match 75%+', icon: 'check', test: (j) => (j.match?.score ?? 0) >= 75 },
];

const APPLIED_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'applied', label: 'Applied', icon: 'check' },
  { id: 'manual', label: 'Needs manual apply', icon: 'question' },
  { id: 'failed', label: 'Failed', icon: 'close' },
];

const appliedAt = (j) => new Date(j.app_created_at || j.applied_at || 0);
const SORTS = {
  match: (a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0) || new Date(b.posted_at) - new Date(a.posted_at),
  newest: (a, b) => new Date(b.posted_at) - new Date(a.posted_at),
  rating: (a, b) => (Number(b.company_rating) || 0) - (Number(a.company_rating) || 0),
  expLow: (a, b) => (a.experience_min ?? 99) - (b.experience_min ?? 99),
  appliedRecent: (a, b) => appliedAt(b) - appliedAt(a),
};

// Card footer in the Applied tab, by result
const appliedNote = (job) => {
  const when = relativeTime(job.app_created_at || job.applied_at).toLowerCase();
  if (job.apply_status === 'failed') return { icon: 'close', text: `Failed ${when}`, tone: 'failed' };
  if (job.apply_status === 'manual') return { icon: 'question', text: `Needs manual apply · ${when}`, tone: 'manual' };
  return { icon: 'check', text: `Applied ${when}`, tone: 'applied' };
};

const isToday = (date) => !!date && new Date(date).toDateString() === new Date().toDateString();

const matchesSearch = (j, q) =>
  !q || [j.title, j.company_name, j.skills, j.location].some((v) => v?.toLowerCase().includes(q));

export function JobsPage() {
  const [view, setView] = useState('reco'); // 'reco' | 'applied'
  const [recoTab, setRecoTab] = useState(RECO_TABS[0].id);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(new Set());
  const [hideSkipped, setHideSkipped] = useState(true);
  const [hideApplied, setHideApplied] = useState(true);
  const [sort, setSort] = useState('match');
  const [appliedFilter, setAppliedFilter] = useState('all');
  const [selected, setSelected] = useState(null);

  const reco = useStoredJobs(RECO_TABS.map((t) => t.id));
  const applied = useAppliedJobs();
  const isApplied = view === APPLIED;
  const applyToday = useApplyToday({
    onFinished: (run) => {
      applied.refresh();
      if (run.state !== 'running') reco.reload();
    },
  });

  const storedJobs = useMemo(() => reco.data?.jobs ?? [], [reco.data]);
  const isCompanyTab = !isApplied && recoTab === COMPANY;
  const recoJobs = useMemo(
    () => storedJobs.filter((j) => (recoTab === COMPANY ? isCompanySite(j) : (j.cluster_id || RECO_TABS[0].id) === recoTab)),
    [storedJobs, recoTab],
  );
  const appliedJobs = useMemo(() => applied.data?.jobs ?? [], [applied.data]);
  const appliedCounts = applied.data?.counts;

  // Today's quota: Naukri's own counter (includes applies on naukri.com) when it's from today,
  // otherwise our count against Naukri's usual 50/day
  const todayQuota = useMemo(() => {
    const q = applied.data?.quota;
    if (!applied.data) return null;
    return isToday(q?.asOf)
      ? { used: q.dailyApplied, total: q.dailyQuota }
      : { used: appliedCounts?.appliedToday ?? 0, total: 50 };
  }, [applied.data, appliedCounts]);
  const quotaStat = (
    <div
      className={`stat stat--quota${todayQuota && todayQuota.used >= todayQuota.total ? ' stat--full' : ''}`}
      title="Applied today / Naukri's daily limit (includes applies made on naukri.com)"
    >
      <span className="stat__value">{todayQuota ? `${todayQuota.used}/${todayQuota.total}` : '–'}</span>
      <span className="stat__label">applied today</span>
    </div>
  );

  // One visibility rule for the list AND the tab counts, so a count = what that tab shows
  const isVisible = useMemo(() => {
    const q = search.trim().toLowerCase();
    // "Hide applied" = everything already tried (applied, failed, needs manual): those live in the Applied tab
    return (j) => (!hideApplied || !['applied', 'failed', 'manual'].includes(j.apply_status))
      && (!hideSkipped || j.apply_status !== 'skipped')
      && FILTERS.every((f) => !active.has(f.id) || f.test(j))
      && matchesSearch(j, q);
  }, [search, hideApplied, hideSkipped, active]);

  // Each job is in exactly one tab, so these + Applied add up to the jobs in the DB
  const counts = useMemo(() => {
    if (!reco.data) return {};
    const out = Object.fromEntries(RECO_TABS.map((t) => [t.id, 0]));
    for (const j of storedJobs) {
      const c = j.cluster_id || RECO_TABS[0].id;
      if (c in out && isVisible(j)) out[c] += 1;
    }
    out[COMPANY] = storedJobs.filter((j) => isCompanySite(j) && isVisible(j)).length;
    return out;
  }, [reco.data, storedJobs, isVisible]);

  const jobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (isApplied) {
      return appliedJobs
        .filter((j) => appliedFilter === 'all' || j.apply_status === appliedFilter)
        .filter((j) => matchesSearch(j, q))
        .sort(SORTS[sort === 'newest' || sort === 'match' ? 'appliedRecent' : sort]);
    }
    return recoJobs.filter(isVisible).sort(SORTS[sort]);
  }, [isApplied, appliedJobs, recoJobs, appliedFilter, search, isVisible, sort]);

  // Hero stats describe what's on screen (same filters as the list)
  const recoStats = useMemo(() => {
    const shown = recoJobs.filter(isVisible);
    return {
      total: shown.length,
      easy: shown.filter(isEasyApply).length,
      fresh: shown.filter((j) => daysSince(j.posted_at) < 2).length,
    };
  }, [recoJobs, isVisible]);

  const openTab = (id) => {
    if (id === APPLIED) {
      setView(APPLIED);
      applied.refresh(); // pick up applications made since last visit
    } else {
      setView('reco');
      setRecoTab(id);
    }
  };

  const toggleFilter = (id) => setActive((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const onJobUpdated = (job) => {
    reco.updateJob(job);
    setSelected(job);
    applied.refresh();
  };

  const current = isApplied ? applied : reco;
  const totalShown = isApplied ? appliedJobs.length : recoJobs.length;

  return (
    <div className="jobs-page">
      <section className={`hero${isApplied ? ' hero--applied' : ''}`}>
        <div>
          <p className="hero__eyebrow">{isApplied ? 'Your applications' : isCompanyTab ? 'Apply on the company website' : 'Naukri recommendations'}</p>
          <h1>{isApplied ? 'Applied jobs' : isCompanyTab ? 'Company site jobs' : 'Jobs picked for you'}</h1>
          <p className="hero__sub">
            {isApplied
              ? 'Every apply attempt: applied, failed and needs-manual, with the answers sent and the reason'
              : isCompanyTab
                ? "These jobs apply on the company's own careers page, so the bot can't apply to them. Best matches first: open one and click Company site to apply."
              : reco.syncing
                ? 'Fetching the latest from Naukri…'
                : reco.data
                  ? `${reco.data.counts.total} jobs saved · ${reco.data.counts.notApplied} not applied · ${reco.data.counts.attempted} in Applied (${reco.data.counts.applied} applied${reco.data.counts.failed ? `, ${reco.data.counts.failed} failed` : ''}${reco.data.counts.manual ? `, ${reco.data.counts.manual} manual` : ''})${reco.data.lastFetchedAt ? ` · last fetched ${new Date(reco.data.lastFetchedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`
                  : 'Loading saved jobs…'}
          </p>
        </div>
        <div className="hero__stats">
          {isApplied ? (
            <>
              <div className="stat"><span className="stat__value">{appliedCounts?.applied ?? '–'}</span><span className="stat__label">applied</span></div>
              {quotaStat}
              <div className="stat"><span className="stat__value">{appliedCounts?.failed ?? '–'}</span><span className="stat__label">failed</span></div>
              <div className="stat"><span className="stat__value">{appliedCounts?.manual ?? '–'}</span><span className="stat__label">need you</span></div>
            </>
          ) : (
            <>
              <div className="stat"><span className="stat__value">{recoStats.total}</span><span className="stat__label">not applied</span></div>
              <div className="stat"><span className="stat__value">{recoStats.easy}</span><span className="stat__label">easy apply</span></div>
              <div className="stat"><span className="stat__value">{recoStats.fresh}</span><span className="stat__label">posted &lt; 2 days</span></div>
              {quotaStat}
            </>
          )}
          <div className="hero__actions">
            <button
              type="button"
              className="btn btn--light"
              onClick={isApplied ? applied.refresh : reco.refresh}
              disabled={current.loading || reco.syncing || applyToday.running}
              title={isApplied ? 'Reload applications' : 'Fetch the latest jobs from Naukri and save them'}
            >
              <Icon name="refresh" className={current.loading || reco.syncing ? 'spin' : ''} />
              {isApplied ? (current.loading ? 'Loading' : 'Refresh') : reco.syncing ? 'Fetching…' : 'Fetch latest jobs'}
            </button>
            <button
              type="button"
              className="btn btn--accent"
              onClick={() => {
                if (window.confirm("Fetch fresh jobs and apply to today's top matches (up to the daily limit)? This runs in the background and takes ~30 min.")) {
                  applyToday.start();
                }
              }}
              disabled={applyToday.running || applyToday.starting || reco.syncing}
              title="Catch-up for missed cron runs: fetch, then apply to the best matches until today's limit"
            >
              <Icon name="bolt" className={applyToday.running ? 'pulse' : ''} />
              {applyToday.running ? 'Applying…' : applyToday.starting ? 'Starting…' : "Apply today's jobs"}
            </button>
          </div>
        </div>
      </section>

      <ApplyTodayStatus {...applyToday} />

      <div className="tabs" role="tablist" aria-label="Job lists">
        {RECO_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={!isApplied && recoTab === t.id}
            className={`tab${!isApplied && recoTab === t.id ? ' tab--active' : ''}`}
            onClick={() => openTab(t.id)}
          >
            {t.label}
            {counts[t.id] != null && <span className="tab__count">{counts[t.id]}</span>}
          </button>
        ))}
        <span className="tabs__divider" aria-hidden="true" />
        <button
          type="button"
          role="tab"
          aria-selected={isCompanyTab}
          className={`tab tab--company${isCompanyTab ? ' tab--active' : ''}`}
          onClick={() => openTab(COMPANY)}
        >
          <Icon name="external" size={15} />Company site
          {counts[COMPANY] != null && <span className="tab__count">{counts[COMPANY]}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isApplied}
          className={`tab tab--applied${isApplied ? ' tab--active' : ''}`}
          onClick={() => openTab(APPLIED)}
        >
          <Icon name="check" size={15} />Applied
          {appliedCounts?.total != null && <span className="tab__count">{appliedCounts.total}</span>}
        </button>
      </div>

      {isApplied && <QuotaBar quota={applied.data?.quota} />}

      <div className="toolbar">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search title, company, skill or city"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="toolbar__filters">
          {isApplied ? (
            APPLIED_FILTERS.map((f) => {
              const n = f.id === 'all' ? appliedCounts?.total : appliedCounts?.[f.id];
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`filter${appliedFilter === f.id ? ' filter--on' : ''}`}
                  aria-pressed={appliedFilter === f.id}
                  onClick={() => setAppliedFilter(f.id)}
                >
                  {f.icon && <Icon name={f.icon} size={14} />}{f.label}
                  {n != null && <span className="filter__count">{n}</span>}
                </button>
              );
            })
          ) : (
            <>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`filter${active.has(f.id) ? ' filter--on' : ''}`}
                  aria-pressed={active.has(f.id)}
                  onClick={() => toggleFilter(f.id)}
                >
                  <Icon name={f.icon} size={14} />{f.label}
                </button>
              ))}
              <button
                type="button"
                className={`filter${hideApplied ? ' filter--on' : ''}`}
                aria-pressed={hideApplied}
                onClick={() => setHideApplied((v) => !v)}
              >
                <Icon name="check" size={14} />Hide applied
              </button>
              <button
                type="button"
                className={`filter${hideSkipped ? ' filter--on' : ''}`}
                aria-pressed={hideSkipped}
                onClick={() => setHideSkipped((v) => !v)}
              >
                <Icon name="eyeOff" size={14} />Hide not interested
              </button>
            </>
          )}
          <select className="sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort jobs">
            {!isApplied && <option value="match">Best match</option>}
            <option value="newest">{isApplied ? 'Recently applied' : 'Newest first'}</option>
            <option value="rating">Company rating</option>
            <option value="expLow">Experience: low to high</option>
          </select>
        </div>
      </div>

      {!isApplied && reco.syncErrors.length > 0 && (
        <div className="alert alert--error">
          <span>Couldn&apos;t fetch from Naukri (showing saved jobs): {reco.syncErrors[0]}</span>
          <button type="button" className="btn btn--ghost" onClick={reco.refresh}>Try again</button>
        </div>
      )}

      {current.error && (
        <div className="alert alert--error">
          <span>Couldn&apos;t load jobs: {current.error}</span>
          <button type="button" className="btn btn--ghost" onClick={current.refresh}>Try again</button>
        </div>
      )}

      {current.loading && !current.data ? (
        <div className="job-grid">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="job-card job-card--skeleton" />)}
        </div>
      ) : jobs.length > 0 ? (
        <>
          <p className="result-count">Showing {jobs.length} of {totalShown} jobs</p>
          <div className="job-grid">
            {jobs.map((job) => (
              <JobCard
                key={job.job_id}
                job={job}
                onOpen={setSelected}
                footerNote={isApplied ? appliedNote(job) : null}
              />
            ))}
          </div>
        </>
      ) : !current.error && (
        <div className="empty">
          <Icon name={isApplied ? 'briefcase' : 'inbox'} size={40} strokeWidth={1.4} />
          {isApplied && totalShown === 0 ? (
            <>
              <h3>No applications yet</h3>
              <p>Open a job and click <strong>Apply now</strong>, or run the auto-apply batch.</p>
            </>
          ) : (
            <>
              <h3>No jobs match</h3>
              <p>Try clearing the search or changing the filters.</p>
            </>
          )}
        </div>
      )}

      {selected && <JobModal job={selected} onClose={() => setSelected(null)} onJobUpdated={onJobUpdated} />}
    </div>
  );
}

// Progress / result of the "Apply today's jobs" background run
function ApplyTodayStatus({ run, running, error, dismiss }) {
  if (error) {
    return (
      <div className="alert alert--error">
        <span>Couldn&apos;t start applying: {error}</span>
        <button type="button" className="btn btn--ghost" onClick={dismiss}>Dismiss</button>
      </div>
    );
  }
  if (!run) return null;

  const counts = `${run.applied} applied${run.manual ? ` · ${run.manual} need manual apply` : ''}${run.failed ? ` · ${run.failed} failed` : ''}`;
  let text;
  if (running) {
    const step = run.phase === 'fetching'
      ? 'Fetching the latest jobs from Naukri…'
      : `${run.done}/${run.total ?? run.target} done · ${counts}${run.waitSec ? ` · next in ~${run.waitSec}s: ${run.current}` : ''}`;
    text = <><strong>Applying to today&apos;s jobs{run.dryRun ? ' (dry run)' : ''}</strong> · {step}</>;
  } else if (run.state === 'failed') {
    text = <><strong>Apply run failed:</strong> {run.error}</>;
  } else if (run.dryRun) {
    text = <><strong>Dry run finished:</strong> {run.total} job(s) would be applied (NAUKRI_APPLY_DRY_RUN=true)</>;
  } else {
    text = (
      <>
        <strong>Done:</strong> {run.total ? counts : 'no new matching jobs to apply to'}
        {` · ${run.appliedBefore + run.applied} applied today`}
        {run.stoppedBecause && ` · stopped: ${run.stoppedBecause}`}
      </>
    );
  }

  const tone = run.state === 'failed' ? 'error' : running ? 'info' : 'success';
  const pct = running && run.total ? Math.round((run.done / run.total) * 100) : null;
  return (
    <div className={`alert alert--${tone} apply-run`}>
      <div className="apply-run__body">
        <span>{text}</span>
        {pct != null && <div className="apply-run__track"><div className="apply-run__fill" style={{ width: `${pct}%` }} /></div>}
      </div>
      {!running && <button type="button" className="btn btn--ghost" onClick={dismiss}>Dismiss</button>}
    </div>
  );
}
