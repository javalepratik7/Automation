// One job in the grid. The whole card is a button that opens the modal.
import { Icon } from '../Icon.jsx';
import { CompanyLogo } from './CompanyLogo.jsx';
import { JobBadges } from './JobBadges.jsx';
import { MatchBadge } from './MatchBadge.jsx';
import { daysSince, splitSkills, timeAgo } from '../../utils/format.js';

export function JobCard({ job, onOpen, footerNote = null }) {
  const skills = splitSkills(job.skills);
  const isFresh = daysSince(job.posted_at) < 2;

  return (
    <button type="button" className={`job-card${job.apply_status === 'skipped' ? ' job-card--dim' : ''}`} onClick={() => onOpen(job)}>
      <div className="job-card__head">
        <div className="job-card__titles">
          <h3 className="job-card__title">{job.title}</h3>
          <p className="job-card__company">
            {job.company_name}
            {job.company_rating != null && (
              <span className="rating"><Icon name="star" size={12} />{Number(job.company_rating).toFixed(1)}</span>
            )}
          </p>
        </div>
        <div className="job-card__side">
          <CompanyLogo src={job.logo_url} name={job.company_name} size={44} />
          {job.match && <MatchBadge score={job.match.score} />}
        </div>
      </div>

      <ul className="meta">
        {job.experience_label && <li><Icon name="briefcase" />{job.experience_label}</li>}
        {job.salary_label && <li><Icon name="rupee" />{job.salary_label}</li>}
        {job.location && <li className="meta__location"><Icon name="pin" />{job.location}</li>}
      </ul>

      {skills.length > 0 && (
        <div className="chips">
          {skills.slice(0, 5).map((s) => <span key={s} className="chip">{s}</span>)}
          {skills.length > 5 && <span className="chip chip--more">+{skills.length - 5}</span>}
        </div>
      )}

      <div className="job-card__foot">
        <JobBadges job={job} />
        {footerNote ? (
          <span className={`posted posted--${footerNote.tone || 'applied'}`}><Icon name={footerNote.icon} size={13} />{footerNote.text}</span>
        ) : (
          <span className={`posted${isFresh ? ' posted--fresh' : ''}`}><Icon name="clock" size={13} />{timeAgo(job.posted_at)}</span>
        )}
      </div>
    </button>
  );
}
