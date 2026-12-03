'use strict';

/**
 * Single source of truth for recruiter-question answers (from Pratik_Javale_Resume.pdf
 * and the Naukri profile). Every answer is derived from these facts, so answers within
 * one application never contradict each other.
 *
 * Strategy (recruiter's view): answer in the way that passes Naukri's recruiter filters
 * and reads well to HR (yes to skills / relocation / work mode, short notice, no offer
 * in hand, expected CTC inside the job budget) while keeping facts consistent.
 */
module.exports = {
  name: 'Pratik Javale',
  currentCity: 'Pune',
  // Matches the Naukri profile's preferred locations
  preferredCities: ['Pune', 'Mumbai', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Ahmedabad', 'Delhi', 'NCR', 'Remote'],
  willingToRelocate: true,

  currentCompany: 'GlobalBees Brands Private Limited',
  currentDesignation: 'Junior Full-Stack Developer',
  totalExperienceYears: 2, // "2+ years" (Oct 2024 → present)

  // HIGH PRIORITY: never fetch, store or apply to jobs from the current employer or its brands
  // (an application there would reach your own company). Matched ignoring case/spaces/punctuation
  // against company name, title, job URL and description. Add more with NAUKRI_BLOCKED_COMPANIES.
  blockedCompanies: ['GlobalBees', 'SeoulSkin', 'Trimfinity', 'UrbanYog', 'MakeMeeBold', 'UrbanGabru'],

  // Notice: NOT serving notice, 1 month, negotiable. No offer in hand.
  notice: { days: 30, label: '1 Month', servingNotice: false, negotiable: true },
  offerInHand: false,

  // CTC in lakhs per annum. When the job shows a salary range, expected = the middle of that range
  // ("14-18 Lacs PA" → 16), never below minExpected; otherwise expectedLakhs.
  ctc: { currentLakhs: 5, expectedLakhs: 8, minExpectedLakhs: 6, fitToBudget: true },

  education: {
    degree: 'B.Tech',
    branch: 'Computer Science & Engineering',
    college: 'Dr. J. J. Magdum College of Engineering',
    year: 2025,
    cgpa: 8.0,
    percentage: 80,
  },

  links: {
    github: 'https://github.com/javalepratik7',
    portfolio: 'https://github.com/javalepratik7',
  },

  // Years per skill (resume). Matched as whole words in the question, case-insensitive.
  skillYears: {
    'react': 2, 'react.js': 2, 'reactjs': 2, 'redux': 2,
    'node': 2, 'node.js': 2, 'nodejs': 2, 'express': 2, 'express.js': 2, 'expressjs': 2,
    'javascript': 2, 'js': 2, 'es6': 2, 'html': 2, 'html5': 2, 'css': 2, 'css3': 2,
    'mern': 2, 'mern stack': 2, 'full stack': 2, 'fullstack': 2, 'full-stack': 2,
    'frontend': 2, 'front end': 2, 'front-end': 2, 'backend': 2, 'back end': 2, 'back-end': 2, 'web development': 2,
    'rest': 2, 'rest api': 2, 'rest apis': 2, 'restful': 2, 'api': 2, 'apis': 2, 'jwt': 2, 'rbac': 2,
    'mysql': 2, 'sql': 2, 'mongodb': 2, 'mongo': 2, 'database': 2, 'databases': 2,
    'aws': 2, 'ec2': 2, 's3': 2, 'nginx': 2, 'pm2': 2, 'linux': 2, 'git': 2, 'github': 2, 'gitlab': 2, 'ci/cd': 2,
    'websocket': 2, 'websockets': 2, 'socket.io': 2, 'webhooks': 2, 'third-party api': 2, 'api integration': 2,
    'next': 1, 'next.js': 1, 'nextjs': 1, 'postgresql': 1, 'postgres': 1, 'redis': 1,
    'react native': 1, 'tailwind': 1, 'material ui': 1, 'mui': 1, 'docker': 1, 'typescript': 1,
    'microservices': 1, 'system design': 1, 'puppeteer': 1, 'stripe': 1, 'payment gateway': 1, 'openai': 1,
  },
  // Years answered for a skill that's not on the resume (positive but modest)
  unknownSkillYears: 1,

  // Short texts (Naukri text answers max 100 chars)
  texts: {
    pitch: 'Full-Stack Developer, 2+ yrs MERN (React, Node.js, MySQL, MongoDB) and AWS; ships production apps',
    reasonForChange: 'Looking for a larger full-stack role with more ownership, scale and growth',
    whyJoin: 'Strong match for my React/Node.js stack; keen to build scalable products with your team',
  },

  // Context for the AI fallback (keep consistent with the facts above)
  resumeText: `Pratik Javale, Full-Stack Developer (MERN, React.js, Node.js, AWS), Pune, Maharashtra.
2+ years experience. B.Tech Computer Science & Engineering 2022-2025, CGPA 8.0.
Status: currently employed, NOT serving notice; notice period 1 month (negotiable); NO offer in hand;
current CTC 5 LPA, expected 8 LPA (flexible to budget, minimum 6 LPA); open to relocation, WFO/hybrid/remote, shifts.
Experience:
- GlobalBees Brands Private Limited, Junior Full-Stack Developer, Jan 2026 - present: internal NPD portal (100+ users, 18-stage
  launch pipeline, RBAC with 6 roles, Microsoft Entra ID SSO/MSAL, Microsoft Graph API, Puppeteer, OpenAI API),
  inventory and purchase-order dashboards across 8 e-commerce platforms, AWS EC2/S3/IAM, Nginx, PM2, GitLab CI/CD,
  CPU/RAM monitoring and alerts, automated reporting.
- Walstar Technologies, Full-Stack Engineer (React & Node.js), Oct 2024 - Dec 2025: education platform with
  real-time communication (Node.js, Express, WebSockets, Zoom APIs, webhooks, JWT), AWS S3/SES/SNS, reusable
  React/Redux components, GSAP/Three.js animations.
Projects: Top Tutors Connect (React, Node, WebSockets, Redis, AWS, Zoom), London Doctors Clinic (React, Redux, Stripe).
Skills: React.js, Next.js, React Native, Redux, JavaScript ES6+, HTML5, CSS3, Tailwind, Material UI; Node.js,
Express.js, REST APIs, WebSockets, Webhooks, JWT, RBAC, third-party API integration; MySQL, PostgreSQL, MongoDB,
Redis; AWS (EC2, S3, RDS, IAM, SES, SNS), Docker (basic), Linux, Nginx, PM2, GitLab CI/CD; system design basics.`,
};
