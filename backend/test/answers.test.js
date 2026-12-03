'use strict';

// Recruiter-question answer engine. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { answerQuestion, isLowConfidence } = require('../src/services/naukriAnswerService');

const YN = [{ id: 'newOption1', label: 'Yes' }, { id: 'newOption2', label: 'No' }];
const NOTICE = ['15 Days or less', '1 Month', '2 Months', '3 Months', 'More than 3 Months', 'Serving Notice Period']
  .map((label, i) => ({ id: String(i), label }));

const ask = (text, { type = 'text', options = [], category = null, job = null } = {}) =>
  answerQuestion({ text, type, options, category, prefill: null, maxLength: 100 }, job);
const one = (...args) => ask(...args).text[0];

test('CTC uses the unit the question asks for (recruiter filters compare numbers)', () => {
  assert.equal(one('What is your current CTC in Lacs per annum?', { category: 'CURRENT_CTC_AUTO_SUGGESTED' }), '5');
  assert.equal(one('What is your expected CTC in Lacs per annum?', { category: 'EXPECTED_CTC_AUTO_SUGGESTED' }), '8');
  assert.equal(one('Current CTC', { category: 'CURRENT_CTC' }), '500000');
  assert.equal(one('Expected CTC', { category: 'EXPECTED_CTC' }), '800000');
  assert.equal(one('Expected monthly salary?'), '66667');
});

test('expected CTC = middle of the job salary range, never below 6 LPA', () => {
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: '14-18 Lacs PA' } }), '16');
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: '10-15 Lacs PA' } }), '12.5');
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: '6.5-9 Lacs P.A.' } }), '8');
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: '3-7 Lacs PA' } }), '6'); // mid 5 → floor 6
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: '2-4 Lacs PA' } }), '6');
  assert.equal(one('Expected CTC in LPA?', { job: { salary_label: 'Not disclosed' } }), '8');
  // Same value in the unit the question asks
  assert.equal(one('Expected CTC', { category: 'EXPECTED_CTC', job: { salary_label: '14-18 Lacs PA' } }), '1600000');
  assert.equal(one('Expected monthly salary?', { job: { salary_label: '14-18 Lacs PA' } }), '133333');
  // Current CTC is a fact: never changed by the job's range
  assert.equal(one('What is your current CTC in Lacs per annum?', { job: { salary_label: '14-18 Lacs PA' } }), '5');
  // Options: the range that contains the middle of the job's range (16 → 15-20)
  const opts = ['0-5 LPA', '5-10 LPA', '10-15 LPA', '15-20 LPA', '20+ LPA'].map((label, i) => ({ id: String(i), label }));
  assert.equal(one('Your expected CTC?', { type: 'radio', options: opts, job: { salary_label: '14-18 Lacs PA' } }), '15-20 LPA');
});

test('CTC ranges as options', () => {
  const opts = ['0-3 LPA', '3-6 LPA', '6-10 LPA', '10+ LPA'].map((label, i) => ({ id: String(i), label }));
  assert.equal(one('Your expected CTC?', { type: 'radio', options: opts }), '6-10 LPA');
  assert.equal(one('Your current CTC?', { type: 'radio', options: opts }), '3-6 LPA');
});

test('offer in hand: No (and offer CTC says so)', () => {
  assert.equal(one('Are you holding any offer ?', { type: 'radio', options: YN }), 'No');
  assert.equal(one('Offer in Hand (CTC in LPA)', { category: 'CURRENT_CTC' }), 'No offer in hand');
});

test('notice answers are consistent: not serving, 1 month, negotiable', () => {
  assert.equal(one('Are you serving the Notice period ?', { type: 'radio', options: YN }), 'No');
  assert.equal(one('What is your notice period?', { type: 'select', options: NOTICE }), '1 Month');
  assert.equal(one('What is your notice period?'), '1 Month (negotiable)');
  assert.equal(one('When will be your Last Working Day?'), 'Not serving notice; can join within 1 month (negotiable)');
  assert.equal(one('Notice Period or Last Working Day'), 'Not serving notice; can join within 1 month (negotiable)');
  assert.equal(one('Can you join within 30 days?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Can you join within 15 days?', { type: 'radio', options: YN }), 'Yes'); // negotiable
  assert.equal(one('Are you an immediate joiner?', { type: 'radio', options: YN }), 'No');
});

test('skills: years from the resume, unknown skills are low-confidence guesses', () => {
  assert.equal(one('How many years of experience do you have in React?'), '2');
  assert.equal(one('How many years of hands-on experience do you have with PostgreSQL, Celery and Redis?'), '1');
  assert.equal(one('How many years of total experience do you have?'), '2');
  const kafka = ask('How many years of experience do you have in Kafka?');
  assert.equal(kafka.text[0], '1');
  assert.ok(isLowConfidence(kafka));
  assert.equal(one('Years of data engineering experience?'), '1'); // not "education"
  const ranges = ['0-1 Years', '2-3 Years', '4+ Years'].map((label, i) => ({ id: String(i), label }));
  assert.equal(one('Select years of React experience', { type: 'radio', options: ranges }), '2-3 Years');
});

test('do-you-have-experience questions: Yes', () => {
  assert.equal(one('Do you have experience designing and developing REST APIs, including authentication?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Have you integrated third-party APIs (Payment, Insurance, KYC)?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Do you have React Native experience?', { type: 'radio', options: YN }), 'Yes'); // "native" ≠ location
  assert.equal(one('Do you have experience managing deployments?', { type: 'radio', options: YN }), 'Yes'); // "manage" ≠ age
});

test('recruiter-preferred option wins for skill questions, not for facts', () => {
  const pref = [{ id: 'a', label: 'Beginner' }, { id: 'b', label: 'Intermediate', preferred: true }, { id: 'c', label: 'Expert' }];
  assert.equal(ask('Rate your expertise in GraphQL', { type: 'radio', options: pref }).strategy, 'rating+preferred');
  const noticePref = NOTICE.map((o) => ({ ...o, preferred: o.label === '15 Days or less' }));
  assert.equal(one('What is your notice period?', { type: 'select', options: noticePref }), '1 Month');
});

test('ratings', () => {
  const lv = ['Beginner', 'Intermediate', 'Expert'].map((label, i) => ({ id: String(i), label }));
  assert.equal(one('Rate your proficiency in Node.js', { type: 'radio', options: lv }), 'Expert');
  assert.equal(one('Rate yourself in Node.js out of 10'), '8');
  assert.equal(one('Rate yourself in Kubernetes out of 5'), '4');
});

test('location / relocation / work conditions', () => {
  assert.equal(one('Current Location', { category: 'CURRENT_LOCATION' }), 'Pune');
  assert.equal(one('Are you currently residing in Bengaluru, Karnataka or willing to relocate to Bengaluru, Karnataka?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Are you comfortable with work from office 5 days a week?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Are you okay with rotational shifts?', { type: 'radio', options: YN }), 'Yes');
});

test('negative-framed questions: No', () => {
  for (const q of ['Do you have any career gap?', 'Do you have any backlogs?', 'Do you require visa sponsorship?', 'Are you a fresher?']) {
    assert.equal(one(q, { type: 'radio', options: YN }), 'No', q);
  }
});

test('education', () => {
  assert.equal(one('Year of passing graduation?'), '2025');
  assert.equal(one('Your graduation percentage?'), '80');
  assert.equal(one('Your CGPA?'), '8');
  assert.equal(one('Highest qualification?'), 'B.Tech in Computer Science & Engineering');
  assert.equal(one('Do you have a B.Tech / B.E degree?', { type: 'radio', options: YN }), 'Yes');
  assert.equal(one('Do you have an MBA?', { type: 'radio', options: YN }), 'No');
});

test('personal data is never guessed', () => {
  assert.equal(ask('What is your date of birth?'), null);
  assert.equal(ask('Gender', { type: 'radio', options: [{ id: 'm', label: 'Male' }, { id: 'f', label: 'Female' }] }), null);
});

test('text answers fit Naukri\'s 100-char limit; date/file questions are not answered', () => {
  for (const t of ['Why should we hire you?', 'Tell us about yourself', 'Reason for job change?', 'Something unexpected here']) {
    const a = ask(t);
    assert.ok(a.text[0].length <= 100, t);
  }
  assert.equal(answerQuestion({ text: 'Upload resume', type: 'file', options: [] }), null);
});
