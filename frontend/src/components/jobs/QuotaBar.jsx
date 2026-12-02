// Naukri's own apply limits (from the latest apply response).
import { timeAgo } from '../../utils/format.js';

function Meter({ label, used, total }) {
  const pct = total ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const level = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : 'ok';
  return (
    <div className="quota__meter">
      <div className="quota__row">
        <span>{label}</span>
        <strong>{used} / {total}</strong>
      </div>
      <div className="quota__track" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={total} aria-label={`${label} quota`}>
        <div className={`quota__fill quota__fill--${level}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function QuotaBar({ quota }) {
  if (!quota) return null;
  return (
    <div className="quota">
      <div className="quota__title">
        Naukri apply quota
        <span>includes applies made on naukri.com · as of {timeAgo(quota.asOf).toLowerCase()}</span>
      </div>
      <Meter label="Today" used={quota.dailyApplied} total={quota.dailyQuota} />
      <Meter label="This month" used={quota.monthlyApplied} total={quota.monthlyQuota} />
    </div>
  );
}
