# Step 7: Recruiter-optimised answer engine

Rewrote `src/services/naukriAnswerService.js` after reviewing real applications as a recruiter would.

## Problems found in real answers
| Question | Old answer | Why it hurt |
|---|---|---|
| Current CTC **in Lacs** | `500000` | reads as 5 lakh lakhs; fails recruiter CTC filters |
| Expected CTC **in Lacs** | `800000` | outside every budget filter → filtered out |
| Serving notice? / Holding offer? | yes / yes | contradicts the 1-month notice; offer holders read as drop-out risk |
| Last Working Day? | resume pitch | nonsense to HR |
| Recruiter-preferred options | ignored | Naukri marks them (`answerOptionsMetadata.preferred`) for shortlisting |

## Design
1. **One fact sheet**: `src/config/applyProfile.js` (notice, offer, CTC, education, location, skill years,
   short texts). Every answer derives from it → answers never contradict each other.
2. **Intent classifier** (first match wins): personal → offer CTC → expected CTC → current CTC →
   offer in hand → serving notice → joining/LWD → notice → negative-framed → current location →
   relocation → work conditions → education year/score → links → company → designation →
   reason for change → rating → years → has-experience → education → why-join → yes/no.
3. **Renderer** maps the value onto the options: recruiter-preferred (skill/opinion intents only),
   notice buckets ("1 Month" for 30 days), numeric ranges (years, CTC), rating levels, yes/no, cities,
   or text in the right unit (≤ 100 chars).

## Recruiter rules encoded
- CTC in the asked unit (lakhs / monthly / rupees); expected CTC **fitted to the job budget**
  (`salary_label` max), never below `minExpectedLakhs` (6).
- Facts (CTC, notice, LWD, offer, serving notice, education, location) never follow "preferred".
- Negative-framed (gap, backlogs, offer in hand, sponsorship, termination, "fresher?") → **No**.
- Skills / relocation / WFO / shifts / travel / bond → **Yes**; "Can you join within N days?" → Yes if
  N ≥ notice or (negotiable and N ≥ 15); "immediate joiner?" → No.
- Personal data (DOB, gender, Aadhaar, PAN, ...) → never guessed or sent to AI → "Needs manual apply".
- `confidence: 'low'` (unknown-skill years, unmatched options, open text) → AI fallback (when it has credit).

## Facts chosen by the user (2 Dec)
Not serving notice, 1 month (negotiable) · no offer in hand · expected 8 LPA fitted to budget, min 6 LPA.

## Tests
`npm test` (node:test, `test/answers.test.js`): every real question from Fatakpay, Numinolabs and
Sketch Brahma plus edge cases ("manage" ≠ age, "React Native" ≠ location, "integrating" ≠ rating,
"data engineering" ≠ education).
