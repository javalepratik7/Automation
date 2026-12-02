'use strict';

// Resume match score used to apply to the best jobs first. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreJob, rankJobs } = require('../src/services/jobMatchService');

const base = { skills: 'React.js,Node.js,MySQL,JavaScript,REST API,AWS', experience_min: 2, experience_max: 5, posted_at: new Date(), company_rating: 4 };
const score = (title, extra = {}) => scoreJob({ ...base, title, ...extra }).score;

test('own stack in the title beats other stacks', () => {
  assert.ok(score('MERN Stack Developer') > score('Java Full Stack Developer'));
  assert.ok(score('Full Stack Developer') > score('Full Stack .NET Developer'));
  assert.ok(score('JavaScript Developer') > score('Python Fullstack Developer'));
  assert.ok(score('Java React Developer') > score('Java Developer'));       // mixed stack still above pure Java
  assert.ok(score('React Developer') > score('Web Development Trainer'));
  assert.ok(score('JavaScript Developer') >= 90);                           // "java" rule must not catch "javascript"
});

test('skills overlap drives the score', () => {
  assert.ok(score('Developer') > score('Developer', { skills: 'Java,Spring Boot,Hibernate,Kafka,Oracle' }));
  assert.deepEqual(scoreJob({ ...base, title: 'Dev', skills: 'React.js,Kafka' }).matchedSkills, ['React.js']);
});

test('experience fit and freshness', () => {
  assert.ok(score('React Developer') > score('React Developer', { experience_min: 6, experience_max: 10 }));
  const old = new Date(Date.now() - 20 * 86400000);
  assert.ok(score('React Developer') > score('React Developer', { posted_at: old }));
});

test('score stays within 0-100 and rankJobs sorts best first', () => {
  for (const t of ['MERN Stack Developer', 'Java Developer', '', 'QA Tester']) {
    const s = score(t);
    assert.ok(s >= 0 && s <= 100, `${t}: ${s}`);
  }
  const ranked = rankJobs([{ ...base, title: 'Java Developer', job_id: 'a' }, { ...base, title: 'React Developer', job_id: 'b' }]);
  assert.equal(ranked[0].job_id, 'b');
});
