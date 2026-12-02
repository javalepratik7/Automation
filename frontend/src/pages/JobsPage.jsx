// src/pages/JobsPage.jsx: recommended jobs in tabs (one per Naukri cluster) plus an
// "Applied" tab with everything the bot applied to. Search, filters, sort, details modal.
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { JobCard } from '../components/jobs/JobCard.jsx';
import { JobModal } from '../components/jobs/JobModal.jsx';
import { QuotaBar } from '../components/jobs/QuotaBar.jsx';
import { useRecommendedJobs } from '../hooks/useRecommendedJobs.js';
import { useAppliedJobs } from '../hooks/useAppliedJobs.js';
import { daysSince, isEasyApply, relativeTime } from '../utils/format.js';

const RECO_TABS = [
  { id: 'RecoCID_recommended', label: 'Handpicked for you' },
  { id: 'apply', label: 'From your applies' },
  { id: 'preference', label: 'Preferences' },
  { id: 'similar_jobs', label: 'Similar jobs' },
];
const APPLIED = 'applied';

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

const matchesSearch = (j, q) =>
  !q || [j.title, j.company_name, j.skills, j.location].some((v) => v?.toLowerCase().includes(q));

export function JobsPage() {
  const [view, setView] = useState('reco'); // 'reco' | 'applied'
  const [recoTab, setRecoTab] = useState(RECO_TABS[0].id);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(new Set());
  const [hideSkipped, setHideSkipped] = useState(true);
  const [sort, setSort] = useState('match');
  const [appliedFilter, setAppliedFilter] = useState('all');
  const [selected, setSelected] = useState(null);

  const reco = useRecommendedJobs(recoTab);
  const applied = useAppliedJobs();
  const isApplied = view === APPLIED;

  const recoJobs = useMemo(() => reco.data?.jobs ?? [], [reco.data]);
  const appliedJobs = useMemo(() => applied.data?.jobs ?? [], [applied.data]);
  const counts = Object.fromEntries((reco.data?.clusters ?? []).map((c) => [c.id, c.jobCount]));
  const appliedCounts = applied.data?.counts;

  const jobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (isApplied) {
      return appliedJobs
        .filter((j) => appliedFilter === 'all' || j.apply_status === appliedFilter)
        .filter((j) => matchesSearch(j, q))
        .sort(SORTS[sort === 'newest' || sort === 'match' ? 'appliedRecent' : sort]);
    }
    return recoJobs
      .filter((j) => !hideSkipped || j.apply_status !== 'skipped')
      .filter((j) => FILTERS.every((f) => !active.has(f.id) || f.test(j)))
      .filter((j) => matchesSearch(j, q))
      .sort(SORTS[sort]);
  }, [isApplied, appliedJobs, recoJobs, appliedFilter, search, active, hideSkipped, sort]);

  const recoStats = useMemo(() => ({
    total: recoJobs.length,
    easy: recoJobs.filter(isEasyApply).length,
    fresh: recoJobs.filter((j) => daysSince(j.posted_at) < 2).length,
  }), [recoJobs]);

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
          <p className="hero__eyebrow">{isApplied ? 'Your applications' : 'Naukri recommendations'}</p>
          <h1>{isApplied ? 'Applied jobs' : 'Jobs picked for you'}</h1>
          <p className="hero__sub">
            {isApplied
              ? 'Everything NaukriBot applied to, with the answers it sent'
              : reco.data?.fetchedAt
                ? `Updated ${reco.data.fetchedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                : 'Fetching the latest from Naukri…'}
          </p>
        </div>
        <div className="hero__stats">
          {isApplied ? (
            <>
              <div className="stat"><span className="stat__value">{appliedCounts?.applied ?? '–'}</span><span className="stat__label">applied</span></div>
              <div className="stat"><span className="stat__value">{appliedCounts?.appliedToday ?? '–'}</span><span className="stat__label">today</span></div>
              <div className="stat"><span className="stat__value">{appliedCounts?.manual ?? '–'}</span><span className="stat__label">need you</span></div>
            </>
          ) : (
            <>
              <div className="stat"><span className="stat__value">{recoStats.total}</span><span className="stat__label">jobs</span></div>
              <div className="stat"><span className="stat__value">{recoStats.easy}</span><span className="stat__label">easy apply</span></div>
              <div className="stat"><span className="stat__value">{recoStats.fresh}</span><span className="stat__label">posted &lt; 2 days</span></div>
            </>
          )}
          <button type="button" className="btn btn--light" onClick={current.refresh} disabled={current.loading}>
            <Icon name="refresh" className={current.loading ? 'spin' : ''} />{current.loading ? 'Loading' : 'Refresh'}
          </button>
        </div>
      </section>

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
                footerNote={isApplied ? { icon: 'check', text: `Applied ${relativeTime(job.app_created_at || job.applied_at).toLowerCase()}` } : null}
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
