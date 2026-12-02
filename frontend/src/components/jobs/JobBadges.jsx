// Apply-type + status badges shared by the card and the modal.
import { Icon } from '../Icon.jsx';
import { isEasyApply } from '../../utils/format.js';

export function JobBadges({ job }) {
  return (
    <div className="badges">
      {job.apply_status === 'applied' && <span className="badge badge--success"><Icon name="check" size={12} />Applied</span>}
      {job.apply_status === 'skipped' && <span className="badge badge--muted"><Icon name="eyeOff" size={12} />Not interested</span>}
      {job.apply_status === 'failed' && <span className="badge badge--danger">Apply failed</span>}
      {job.apply_status === 'manual' && <span className="badge badge--warn">Apply manually</span>}
      {isEasyApply(job) && <span className="badge badge--brand"><Icon name="bolt" size={12} />Easy apply</span>}
      {!!job.has_questionnaire && <span className="badge badge--warn"><Icon name="question" size={12} />Questions</span>}
      {!!job.is_company_apply && <span className="badge badge--info"><Icon name="external" size={12} />Company site</span>}
      {!!job.is_walkin && <span className="badge badge--info"><Icon name="users" size={12} />Walk-in</span>}
    </div>
  );
}
