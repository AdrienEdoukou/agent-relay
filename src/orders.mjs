// Reading an order: a small text file that says who should do what, and when.
const FIELD = /^([a-z]+)\s*:\s*(.*)$/i;
const THEN = /^-{3,}\s*then\s*:\s*([a-z0-9-]{1,40})\s*-*\s*$/i;
const DATE = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::\d\d)?\s*(Z|[+-]\d\d:?\d\d)$/;
export const LONGEST = 64_000;

export function readDate(text) {
  const found = DATE.exec(text.trim());
  if (!found) throw new Error(`"after" needs a date, a time and a time zone, such as 2027-01-05T07:30+01:00. Got: ${text}`);
  const [, year, month, day, hour, minute, zone] = found;
  const time = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:00${zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone}`);
  // 31 April becomes 1 May in JavaScript: refuse it instead of running on another day.
  const wall = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute));
  if (!Number.isFinite(time) || wall.getUTCDate() !== +day || wall.getUTCHours() !== +hour) throw new Error(`No such date: ${text}`);
  return time;
}

// to: build                      the first step, with its own fields
// after: 2027-01-05T07:30+01:00
//
// Fix the sign-in test.
//
// --- then: review ---           the next step, which receives the result of this one
// Try to break what was changed.
export function readOrder(text, targets) {
  if (text.length > LONGEST) throw new Error(`An order can be ${LONGEST} characters long at most.`);
  const lines = text.replaceAll('\r\n', '\n').replace(/^\uFEFF/, '').split('\n');
  const fields = {};
  while (lines.length) {
    const line = lines[0].trim();
    if (!line && !Object.keys(fields).length) { lines.shift(); continue; }
    const field = FIELD.exec(line);
    if (!field || !['to', 'after'].includes(field[1].toLowerCase())) break;
    const name = field[1].toLowerCase();
    if (name in fields) throw new Error(`"${name}" is written twice.`);
    fields[name] = field[2].trim();
    lines.shift();
  }
  if (!fields.to) throw new Error('The first line must say who does it, such as "to: build".');
  const steps = [{ target: fields.to.toLowerCase(), body: [] }];
  for (const line of lines) {
    const then = THEN.exec(line.trim());
    if (then) steps.push({ target: then[1].toLowerCase(), body: [] });
    else steps.at(-1).body.push(line);
  }
  if (steps.length > 6) throw new Error('An order can have 6 steps at most.');
  for (const step of steps) {
    step.body = step.body.join('\n').trim();
    if (!Object.hasOwn(targets, step.target)) throw new Error(`Unknown target: ${step.target}. Known: ${Object.keys(targets).join(', ')}.`);
    if (!step.body) throw new Error(`The step for ${step.target} says nothing to do.`);
  }
  return { after: fields.after ? readDate(fields.after) : 0, steps };
}
