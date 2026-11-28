import { writeFileSync } from 'node:fs';
import { loadContent } from './load.js';
import { planSchedule } from './schedule.js';
import { validateContent } from './validate.js';

const content = loadContent('content');
const today = new Date().toISOString().slice(0, 10);
const plan = planSchedule({ schedule: content.schedule, questions: content.questions, today });

// Check the planned schedule, not the old one: a new S makes the old 3-question days from S invalid until they are planned again.
const errors = validateContent({ ...content, schedule: plan.schedule });
if (errors.length) {
	for (const error of errors) console.error(error);
	console.error('Fix these errors first. Run npm run content:check.');
	process.exit(1);
}
writeFileSync('content/schedule.json', `${JSON.stringify(plan.schedule, null, '\t')}\n`);

const range = plan.added.length
	? ` (${plan.added[0].date} to ${plan.added[plan.added.length - 1].date})`
	: '';
console.log(`Planned ${plan.added.length} new days${range}. ${plan.unused} approved questions are not used yet.`);
if (plan.futureDays < 7) {
	console.warn(`Warning: only ${plan.futureDays} future days have a puzzle. Approve more questions.`);
}
