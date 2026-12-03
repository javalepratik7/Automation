'use strict';

// Current employer + its brands must never be fetched, stored or applied to. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { blockedBy } = require('../src/services/companyBlocklist');

test('blocks the employer and every brand, however the name is written', () => {
  assert.equal(blockedBy({ company_name: 'GlobalBees Brands Private Limited' }), 'GlobalBees');
  assert.equal(blockedBy({ company_name: 'Globalbees' }), 'GlobalBees');
  assert.equal(blockedBy({ company_name: 'Seoul Skin' }), 'SeoulSkin');
  assert.equal(blockedBy({ company_name: 'TRIMFINITY' }), 'Trimfinity');
  assert.equal(blockedBy({ company_name: 'Urban Yog' }), 'UrbanYog');
  assert.equal(blockedBy({ company_name: 'Make Mee Bold' }), 'MakeMeeBold');
  assert.equal(blockedBy({ company_name: 'Urban-Gabru' }), 'UrbanGabru');
});

test('catches consultancies posting on a brand\'s behalf (title, URL, description)', () => {
  assert.equal(blockedBy({ company_name: 'ABC Consultants', title: 'React Developer for UrbanGabru' }), 'UrbanGabru');
  assert.equal(blockedBy({ company_name: 'ABC Consultants', jd_url: 'https://www.naukri.com/job-listings-node-developer-globalbees-brands-gurugram-1-to-3-years-0112' }), 'GlobalBees');
  assert.equal(blockedBy({ company_name: 'XYZ HR', description: '<p>Our client <b>Seoul-Skin</b> is hiring</p>' }), 'SeoulSkin');
});

test('other companies are not blocked', () => {
  assert.equal(blockedBy({ company_name: 'Mobilise', title: 'Software Developer (MERN Stack)', description: 'Global e-commerce brands' }), null);
  assert.equal(blockedBy({ company_name: 'Urban Company', title: 'SDE 1' }), null);
  assert.equal(blockedBy(null), null);
});
