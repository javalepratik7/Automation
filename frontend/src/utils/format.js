// src/utils/format.js: small display helpers.

const DAY = 24 * 60 * 60 * 1000;

/** "Today", "Yesterday", "3 days ago", "2 weeks ago" ... */
export function timeAgo(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  return ms < DAY ? 'Today' : daysAgoLabel(Math.floor(ms / DAY));
}

/** "Just now", "5 min ago", "3h ago", "Yesterday"... for event times (applied at). */
export function relativeTime(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}h ago`;
  return daysAgoLabel(Math.floor(ms / DAY));
}

function daysAgoLabel(days) {
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} week${days < 14 ? '' : 's'} ago`;
  return `${Math.floor(days / 30)} month${days < 60 ? '' : 's'} ago`;
}

export function daysSince(iso) {
  return iso ? (Date.now() - new Date(iso).getTime()) / DAY : Infinity;
}

export function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
}

export function formatDateTime(iso) {
  return iso
    ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : '-';
}

/** "React,Node, react ,," → ["React", "Node"] (trimmed, de-duplicated case-insensitively). */
export function splitSkills(skills) {
  const seen = new Set();
  return (skills || '').split(',').map((s) => s.trim()).filter((s) => {
    const key = s.toLowerCase();
    if (!s || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function compactNumber(n) {
  return n == null ? '' : new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(n);
}

/** Can be applied on Naukri without recruiter questions or an external site. */
export function isEasyApply(job) {
  return !job.has_questionnaire && !job.is_company_apply;
}

/** Stable pastel colour for a company's initials avatar. */
export function colorFor(text = '') {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 92%)`;
}

export function initials(text = '') {
  return text.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

/** Naukri snippets contain raw HTML (<br>, <b>, &amp;): turn into plain text. */
export function cleanText(html = '') {
  const withBreaks = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div)>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
