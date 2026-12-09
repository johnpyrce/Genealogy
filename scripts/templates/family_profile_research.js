function renderProfileResearch(rows, onPick) {
 const element = id => document.getElementById(id);
 const branch = element('research-branch');
 const kind = element('research-kind');
 const status = element('research-status');
 const worklist = element('research-worklist');
 const branches = [...new Set(rows.map(row => row.branch))].sort();
 const kinds = [...new Set(rows.map(row => row.kind))].sort();
 const prototypeStatuses = ['Located, needs linking', 'Cataloged, needs searching',
  'Possible source, coverage unverified', 'Searched, no match', 'Cited', 'Loaded tree'];
 for (const [select, options] of [[branch, branches], [kind, kinds], [status, prototypeStatuses]]) {
  for (const option of options) select.add(new Option(option, option));
  select.addEventListener('change', updateWorklist);
 }
 const make = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
 };
 const matrix = element('research-matrix');
 const matrixButtons = [];
 const header = matrix.tHead.rows[0];
 for (const type of kinds) {
  const heading = make('th', type);
  heading.scope = 'col';
  header.append(heading);
 }
 for (const group of branches) {
  const line = matrix.tBodies[0].insertRow();
  const heading = make('th', group);
  heading.scope = 'row';
  line.append(heading);
  for (const type of kinds) {
   const cell = line.insertCell();
   const count = rows.filter(row => row.branch === group && row.kind === type).length;
   if (!count) {
    cell.textContent = '—';
    continue;
   }
   const button = make('button', count);
   button.type = 'button';
   button.setAttribute('aria-label', `${group}, ${type}, ${count} ${count === 1 ? 'entry' : 'entries'}`);
   button.addEventListener('click', () => {
    branch.value = group;
    kind.value = type;
    status.value = '';
    updateWorklist();
   });
   cell.append(button);
   matrixButtons.push({button, group, type});
  }
 }
 element('research-reset').addEventListener('click', () => {
  branch.value = kind.value = status.value = '';
  updateWorklist();
 });

 function updateWorklist() {
  const matches = rows.filter(row => (!branch.value || row.branch === branch.value) &&
   (!kind.value || row.kind === kind.value) && (!status.value || row.status === status.value));
  matches.sort((a, b) => prototypeStatuses.indexOf(a.status) - prototypeStatuses.indexOf(b.status));
  element('research-count').textContent = matches.length
   ? `${matches.length} of ${rows.length} research entries` : 'No research entries match these filters.';
  for (const {button, group, type} of matrixButtons) {
   button.setAttribute('aria-pressed', String(branch.value === group && kind.value === type && !status.value));
  }
  worklist.replaceChildren(...matches.map(row => {
   const line = document.createElement('tr');
   const heading = make('th', '');
   heading.scope = 'row';
   const detail = document.createElement('details');
   detail.append(make('summary', row.source), make('p', row.detail));
   if (row.url) {
    const link = make('a', 'Open collection catalog');
    link.href = row.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    detail.append(link);
   }
   if (row.people.length) {
    const button = make('button', 'Select people');
    button.type = 'button';
    button.addEventListener('click', () => onPick(new Set(row.people), row.source, {mode:'replace'}));
    detail.append(button);
   }
   heading.append(detail);
   line.append(heading, make('td', row.question), make('td', row.branch),
    make('td', row.kind), make('td', row.coverage), make('td', row.status));
   return line;
  }));
 }
 updateWorklist();
}

function renderProfileGaps(data, openPeople) {
 const table = document.getElementById('gaps-table');
 const source = document.getElementById('gaps-source');
 const lineage = document.getElementById('gaps-lineage');
 const ancestor = document.getElementById('gaps-ancestor');
 const reports = data.coverage.sources;
 const columns = ['Birth year', 'Birthplace', 'Death year', 'Death place',
  'Parent recorded', 'Parent-family citation'];
 const names = new Intl.Collator('pl');
 const name = person => [person.first, person.surname].filter(Boolean).join(' ') || 'Name unknown';
 for (const [index, report] of reports.entries()) source.add(new Option(report.label, index));
 document.getElementById('gaps-source-control').hidden = reports.length < 2;
 for (const segment of data.segments) lineage.add(new Option(segment.label, segment.index));
 document.getElementById('gaps-lineage-control').hidden = !data.segments.length;
 const sorted = [...data.people].sort((a, b) => names.compare(a.surname, b.surname) ||
  names.compare(a.first, b.first) || a.id - b.id);
 for (const person of sorted) ancestor.add(new Option(`${name(person)} · ID ${person.id}`, person.id));

 const parents = new Map();
 for (const family of data.families) {
  for (const child of family.children) {
   if (!parents.has(child)) parents.set(child, []);
   parents.get(child).push(...family.parents);
  }
 }
 for (const label of columns) {
  const heading = document.createElement('th');
  heading.scope = 'col';
  heading.textContent = label;
  table.tHead.rows[0].append(heading);
 }
 for (const filter of [source, lineage, ancestor]) filter.addEventListener('change', render);
 render();

 function render() {
  // Collect each unique person once, including when a recorded ancestor occupies multiple positions.
  const ancestors = new Set();
  if (ancestor.value) {
   const start = Number(ancestor.value);
   const seen = new Set([start]);
   const pending = [...(parents.get(start) || [])];
   while (pending.length) {
    const id = pending.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    ancestors.add(id);
    pending.push(...(parents.get(id) || []));
   }
  }
  const activeReports = source.value ? [reports[Number(source.value)]] : reports;
  const metrics = columns.map(label => {
   const available = activeReports.map(report => report.research_gaps?.[label]).filter(Boolean);
   if (!available.length) return null;
   const [eligible, recorded, qualified] = ['eligible', 'recorded', 'qualified'].map(key =>
    new Set(available.flatMap(metric => metric[key])));
   const exact = new Set(available.flatMap(metric => {
    const qualifiedInSource = new Set(metric.qualified);
    return metric.recorded.filter(id => !qualifiedInSource.has(id));
   }));
   for (const id of exact) qualified.delete(id);
   return {eligible, recorded, qualified};
  });
  const inSource = metrics[0]?.eligible ?? new Set();
  const people = data.people.filter(person => inSource.has(person.id) &&
   (!lineage.value || person.segment === Number(lineage.value)) &&
   (!ancestor.value || ancestors.has(person.id)));
  document.getElementById('gaps-count').textContent = people.length
   ? `${people.length} people in scope` : 'No people in this scope.';
  const groups = new Map();
  for (const person of people) {
   if (!groups.has(person.generation)) groups.set(person.generation, []);
   groups.get(person.generation).push(person);
  }
  const body = table.tBodies[0];
  body.replaceChildren();
  if (!people.length) return;
  addRow('All in scope', people);
  for (const generation of [...groups.keys()].sort((a, b) => (a || Infinity) - (b || Infinity))) {
   addRow(generation ? `Generation ${generation}` : 'Unaligned', groups.get(generation));
  }

  function addRow(label, members) {
   const row = body.insertRow();
   const heading = document.createElement('th');
   heading.scope = 'row';
   heading.textContent = label;
   row.append(heading);
   for (const [index, metric] of metrics.entries()) {
    const cell = row.insertCell();
    if (!metric) {
     cell.textContent = 'Unavailable';
     continue;
    }
    const eligible = members.filter(person => metric.eligible.has(person.id));
    if (!eligible.length) {
     cell.textContent = 'None eligible';
     continue;
    }
    const missing = eligible.filter(person => !metric.recorded.has(person.id));
    const qualified = eligible.filter(person => metric.qualified.has(person.id)).length;
    const count = `${eligible.length - missing.length} of ${eligible.length} recorded`;
    cell.style.setProperty('--gap-shade', String(missing.length / eligible.length * .40));
    if (missing.length) {
     const button = document.createElement('button');
     button.type = 'button';
     button.textContent = `${missing.length} missing`;
     button.setAttribute('aria-label', `${label}, ${columns[index]}, ${missing.length} missing`);
     button.addEventListener('click', () => openPeople(new Set(missing.map(person => person.id)),
      `${columns[index]} missing · ${label}`));
     cell.append(button);
    }
    const context = document.createElement('span');
    context.textContent = qualified ? `${count} · ${qualified} qualified` : count;
    cell.append(context);
   }
  }
 }
}
