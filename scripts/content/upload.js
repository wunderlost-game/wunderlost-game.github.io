/**
 * Writes the content to the database. Call it inside a transaction.
 * A puzzle day that has plays, today and a past day must stay the same. The answers of the questions
 * in a day that has plays must also stay the same. The schedule replaces all other puzzle days.
 * @param {import('postgres').TransactionSql} tx
 * @param {{ countries: { code: string, name: string }[], questions: import('./validate.js').Question[],
 *   schedule: import('./schedule.js').Day[] }} content
 * @returns {Promise<{ countries: number, questions: number, puzzles: number }>}
 */
export async function uploadContent(tx, { countries, questions, schedule }) {
	// Today and the past come from the clock of the database, as in public.get_puzzle.
	const locked = await tx`
		select z.date::text as date, z.number, z.question_ids, x.played from private.puzzles z,
			lateral (select exists (select 1 from private.plays p where p.date = z.date) as played) x
		where x.played or z.date <= (now() at time zone 'utc')::date`;

	const byDate = new Map(schedule.map((day) => [day.date, day]));
	const changedDays = locked
		.filter((old) => {
			const day = byDate.get(old.date);
			return !day || day.number !== old.number || day.questions.join() !== old.question_ids.join();
		})
		.map((old) => old.date);
	if (changedDays.length) {
		throw new Error(
			`These puzzle days have plays or are not in the future, so the schedule must keep them the same: ${changedDays.join(', ')}`
		);
	}

	const playedIds = locked.filter((old) => old.played).flatMap((old) => old.question_ids);
	const stored = playedIds.length
		? await tx`select id, answers from private.questions where id = any(${playedIds})`
		: [];
	/** @param {string[]} answers */
	const key = (answers) => [...answers].sort().join();
	const newAnswers = new Map(questions.map((q) => [q.id, key(q.answers)]));
	const changedQuestions = stored.filter((row) => newAnswers.get(row.id) !== key(row.answers)).map((row) => row.id);
	if (changedQuestions.length) {
		throw new Error(
			`These questions are in puzzle days that have plays, so their answers must stay the same: ${changedQuestions.join(', ')}`
		);
	}

	if (countries.length) {
		await tx`
			insert into public.countries ${tx(countries.map(({ code, name }) => ({ code, name })))}
			on conflict (code) do update set name = excluded.name`;
	}
	if (questions.length) {
		const rows = questions.map((q) => ({
			id: q.id,
			category: q.category,
			difficulty: q.difficulty,
			prompt: q.prompt,
			answers: q.answers,
			note: q.note ?? '',
			source: q.source,
			as_of: q.asOf || null,
			status: q.status,
			terms: tx.json(q.terms ?? [])
		}));
		await tx`
			insert into private.questions ${tx(rows)}
			on conflict (id) do update set
				category = excluded.category, difficulty = excluded.difficulty, prompt = excluded.prompt,
				answers = excluded.answers, note = excluded.note, source = excluded.source,
				as_of = excluded.as_of, status = excluded.status, terms = excluded.terms`;
	}

	await tx`
		delete from private.puzzles z
		where z.date > (now() at time zone 'utc')::date
			and not exists (select 1 from private.plays p where p.date = z.date)`;
	const lockedDates = new Set(locked.map((old) => old.date));
	const days = schedule
		.filter((day) => !lockedDates.has(day.date))
		.map((day) => ({ date: day.date, number: day.number, question_ids: day.questions }));
	if (days.length) await tx`insert into private.puzzles ${tx(days)}`;
	return { countries: countries.length, questions: questions.length, puzzles: schedule.length };
}
