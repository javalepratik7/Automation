// Job details modal: Esc / backdrop click closes, body scroll is locked while open.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon.jsx';
import { CompanyLogo } from './CompanyLogo.jsx';
import { JobBadges } from './JobBadges.jsx';
import { MatchBadge } from './MatchBadge.jsx';
import { cleanText, compactNumber, formatDate, formatDateTime, splitSkills, timeAgo } from '../../utils/format.js';
import { api } from '../../services/api.js';

const CLUSTER_NAMES = {
  RecoCID_recommended: 'Handpicked for you',
  apply: 'From your applies',
  preference: 'Your preferences',
  similar_jobs: 'Similar jobs',
};

// Backend apply result status → naukri_jobs.apply_status
const JOB_STATUS = { applied: 'applied', unverified: 'applied', manual: 'manual', failed: 'failed' };
const RESULT_STYLE = {
  applied: { cls: 'success', title: 'Application sent' },
  unverified: { cls: 'warn', title: 'Sent, but Naukri did not confirm' },
  manual: { cls: 'warn', title: 'Needs manual apply' },
  failed: { cls: 'danger', title: 'Apply failed' },
};

export function JobModal({ job, onClose, onJobUpdated }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [applyStep, setApplyStep] = useState('idle'); // idle | confirm | applying | done
  const [applyResult, setApplyResult] = useState(null);
  const applyPanelRef = useRef(null);

  // Bring the confirm / progress / result panel into view when it appears
  useEffect(() => {
    if (applyStep !== 'idle') applyPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [applyStep]);

  // Runs once per open (onClose via ref, so a new parent callback doesn't re-run it)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current();
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const apply = async () => {
    setApplyStep('applying');
    setError(null);
    try {
      const res = await api.post(`/naukri/jobs/${job.job_id}/apply`);
      const result = res.data.data;
      setApplyResult(result);
      setApplyStep('done');
      onJobUpdated({ ...job, apply_status: JOB_STATUS[result.status] || job.apply_status, apply_message: result.message });
    } catch (err) {
      setError(err.message);
      setApplyStep('idle');
    }
  };

  const canApply = !job.is_company_apply && !['applied'].includes(job.apply_status) && applyStep !== 'done';

  const setStatus = async (status) => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.patch(`/naukri/jobs/${job.job_id}/status`, { status });
      onJobUpdated(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const skills = splitSkills(job.skills);
  const facts = [
    { icon: 'briefcase', label: 'Experience', value: job.experience_label },
    { icon: 'rupee', label: 'Salary', value: job.salary_label },
    { icon: 'pin', label: 'Location', value: job.location, wide: true },
    { icon: 'users', label: 'Openings', value: job.vacancy },
    { icon: 'calendar', label: 'Posted', value: job.posted_at && `${formatDate(job.posted_at)} · ${timeAgo(job.posted_at)}` },
    { icon: 'inbox', label: 'Found in', value: CLUSTER_NAMES[job.cluster_id] || job.cluster_id },
    { icon: 'hash', label: 'Job ID', value: job.job_id },
  ].filter((f) => f.value != null && f.value !== '');

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="job-modal-title">
        <header className="modal__header">
          <CompanyLogo src={job.logo_url} name={job.company_name} size={60} />
          <div className="modal__titles">
            <h2 id="job-modal-title">{job.title}</h2>
            <p className="modal__company">
              <Icon name="building" size={15} />{job.company_name}
              {job.company_rating != null && (
                <a className="rating rating--link" href={job.reviews_url || undefined} target="_blank" rel="noreferrer">
                  <Icon name="star" size={13} />{Number(job.company_rating).toFixed(1)}
                  {job.company_reviews != null && <span>· {compactNumber(job.company_reviews)} reviews</span>}
                </a>
              )}
            </p>
            <JobBadges job={job} />
          </div>
          <button ref={closeRef} type="button" className="icon-btn modal__close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className="modal__body">
          <dl className="facts">
            {facts.map((f) => (
              <div key={f.label} className={`fact${f.wide ? ' fact--wide' : ''}`}>
                <dt><Icon name={f.icon} size={14} />{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>

          {job.description && (
            <section className="modal__section">
              <h3>About the role</h3>
              <p className="description">{cleanText(job.description)}</p>
              <p className="hint">This is Naukri&apos;s summary. The full description is on the job page.</p>
            </section>
          )}

          {job.match && (
            <section className="modal__section">
              <h3>Resume match</h3>
              <div className="match-panel">
                <MatchBadge score={job.match.score} large />
                <ul className="match-bars">
                  {[
                    ['Skills', job.match.breakdown.skills, 50],
                    ['Title', job.match.breakdown.title, 20],
                    ['Experience', job.match.breakdown.experience, 15],
                    ['Freshness', job.match.breakdown.freshness, 10],
                    ['Company rating', job.match.breakdown.rating, 5],
                  ].map(([label, value, max]) => (
                    <li key={label}>
                      <span>{label}</span>
                      <span className="match-bars__track">
                        <span className={`match-bars__fill${value < 0 ? ' match-bars__fill--neg' : ''}`} style={{ width: `${Math.max(4, (Math.abs(value) / max) * 100)}%` }} />
                      </span>
                      <span className="match-bars__value">{value > 0 ? '+' : ''}{value}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {job.match.reasons.length > 0 && <p className="hint">{job.match.reasons.join(' · ')}</p>}
            </section>
          )}

          {skills.length > 0 && (
            <section className="modal__section">
              <h3>Skills</h3>
              <div className="chips">
                {skills.map((s) => (
                  <span key={s} className={`chip${job.match?.matchedSkills?.includes(s) ? ' chip--match' : ''}`}>{s}</span>
                ))}
              </div>
              {job.match?.matchedSkills?.length > 0 && <p className="hint">Highlighted skills are on your resume.</p>}
            </section>
          )}

          <section className="modal__section">
            <h3>How to apply</h3>
            <ul className="apply-notes">
              {job.is_company_apply
                ? <li><Icon name="external" size={14} />Applies on the company&apos;s own website, so it won&apos;t be auto-applied.</li>
                : <li><Icon name="check" size={14} />Applies directly on Naukri.</li>}
              {job.has_questionnaire
                ? <li><Icon name="question" size={14} />The recruiter asks screening questions when you apply.</li>
                : <li><Icon name="bolt" size={14} />No screening questions: one-click apply.</li>}
              {job.apply_message && !job.app_status && !applyResult && <li><Icon name="inbox" size={14} />{job.apply_message}</li>}
            </ul>
          </section>

          <div ref={applyPanelRef}>
          {applyStep === 'confirm' && (
            <div className="apply-confirm">
              <Icon name="bolt" size={18} />
              <div>
                <strong>Send a real application to {job.company_name}?</strong>
                <p>
                  {job.has_questionnaire
                    ? 'Recruiter questions will be answered automatically from your resume.'
                    : 'This job has no screening questions.'}{' '}
                  This can&apos;t be undone.
                </p>
              </div>
            </div>
          )}

          {applyStep === 'applying' && (
            <div className="apply-progress">
              <span className="spinner" aria-hidden="true" />
              {job.has_questionnaire ? 'Applying and answering recruiter questions…' : 'Applying…'}
            </div>
          )}

          {!applyResult && job.app_status && (
            <section className={`apply-result apply-result--${RESULT_STYLE[job.app_status]?.cls || 'warn'}`}>
              <h3>{RESULT_STYLE[job.app_status]?.title || job.app_status}</h3>
              <p>
                {formatDateTime(job.app_created_at)} · {job.app_triggered_by === 'auto' ? 'auto-apply' : 'applied from the app'}
              </p>
              {job.app_message && <p>{job.app_message}</p>}
              {job.app_qa?.length > 0 ? (
                <ol className="qa-list">
                  {job.app_qa.map((x) => (
                    <li key={x.questionId}>
                      <span className="qa-list__q">{x.question}</span>
                      <span className="qa-list__a">{x.answer}</span>
                    </li>
                  ))}
                </ol>
              ) : job.app_status === 'applied' && <p>No recruiter questions were asked.</p>}
            </section>
          )}

          {applyResult && (
            <section className={`apply-result apply-result--${RESULT_STYLE[applyResult.status]?.cls || 'warn'}`}>
              <h3>{RESULT_STYLE[applyResult.status]?.title || applyResult.status}</h3>
              <p>{applyResult.message}</p>
              {applyResult.qa?.length > 0 && (
                <ol className="qa-list">
                  {applyResult.qa.map((x) => (
                    <li key={x.questionId}>
                      <span className="qa-list__q">{x.question}</span>
                      <span className="qa-list__a">{x.answer}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
          </div>

          {error && <p className="alert alert--error">{error}</p>}
        </div>

        <footer className="modal__footer">
          {job.apply_status === 'skipped' ? (
            <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => setStatus('new')}>
              <Icon name="undo" />Undo not interested
            </button>
          ) : job.apply_status !== 'applied' && (
            <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => setStatus('skipped')}>
              <Icon name="eyeOff" />Not interested
            </button>
          )}
          <div className="modal__footer-right">
            {!!job.is_company_apply && job.company_apply_url && (
              <a className="btn btn--secondary" href={job.company_apply_url} target="_blank" rel="noreferrer">
                Company site<Icon name="external" />
              </a>
            )}
            {job.jd_url && (
              <a className={`btn ${canApply ? 'btn--secondary' : 'btn--primary'}`} href={job.jd_url} target="_blank" rel="noreferrer">
                View on Naukri<Icon name="external" />
              </a>
            )}
            {canApply && applyStep === 'idle' && (
              <button type="button" className="btn btn--primary" onClick={() => setApplyStep('confirm')}>
                <Icon name="bolt" />Apply now
              </button>
            )}
            {applyStep === 'confirm' && (
              <>
                <button type="button" className="btn btn--ghost" onClick={() => setApplyStep('idle')}>Cancel</button>
                <button type="button" className="btn btn--primary" onClick={apply}>
                  <Icon name="check" />Yes, apply
                </button>
              </>
            )}
            {applyStep === 'applying' && (
              <button type="button" className="btn btn--primary" disabled>
                <Icon name="refresh" className="spin" />Applying
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
