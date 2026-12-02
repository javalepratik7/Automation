// Resume match score (0-100) as a small coloured pill.
const matchLevel = (score) => (score >= 75 ? 'high' : score >= 55 ? 'mid' : 'low');

export function MatchBadge({ score, large = false }) {
  return (
    <span className={`match match--${matchLevel(score)}${large ? ' match--large' : ''}`} title="How well this job matches your resume">
      {score}% match
    </span>
  );
}
