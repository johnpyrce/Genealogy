function sourceEntry(source) {
 const paragraph = document.createElement('p');
 const text = `${source.title} · ${source.reference}`;
 let offset = 0;
 for (const match of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"“”]+/giu)) {
  let address = match[0].replace(/[.,;:!?'’]+$/u, '');
  // Keep balanced parentheses in URLs such as Wikipedia article titles.
  while (address.endsWith(')') && address.split(')').length > address.split('(').length) {
   address = address.slice(0, -1);
  }
  const href = /^www\./i.test(address) ? 'https://' + address : address;
  try {
   new URL(href);
  } catch {
   continue;
  }
  paragraph.append(text.slice(offset, match.index));
  const link = document.createElement('a');
  link.href = href;
  link.textContent = address;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  paragraph.append(link);
  offset = match.index + address.length;
 }
 paragraph.append(text.slice(offset));
 return paragraph;
}

function renderProfileResearch({entries, suggestions}, imported, people) {
 const body = document.getElementById('source-types');
 document.getElementById('source-counting').textContent = imported
  ? 'Counts include source records and distinct inline citation titles in each GEDCOM. Types are estimated from titles. A source counts as cited when a person or family record references it.'
  : 'Counts come from the source registry. A source counts as cited when it has evidence linked to a person or family.';
 const groups = new Map();
 for (const entry of entries) {
  if (!groups.has(entry.kind)) groups.set(entry.kind, []);
  groups.get(entry.kind).push(entry);
 }
 renderSourceUsage(people, groups);
 if (!groups.size) body.insertRow().insertCell().textContent = 'No sources found in this profile.';
 for (const [kind, sources] of [...groups].sort((a, b) =>
  b[1].length - a[1].length || a[0].localeCompare(b[0]))) {
  const row = body.insertRow();
  const heading = document.createElement('th');
  heading.scope = 'row';
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = kind;
  details.append(summary);
  for (const source of sources) {
   const item = sourceEntry(source);
   item.append(` · ${source.links} linked person or family records`);
   details.append(item);
  }
  heading.append(details);
  row.append(heading);
  row.insertCell().textContent = sources.length;
  row.insertCell().textContent = sources.filter(source => source.links > 0).length;
 }
 const list = document.getElementById('source-suggestions');
 for (const {kind, reason} of suggestions) {
  const item = document.createElement('li');
  const label = document.createElement('strong');
  label.textContent = kind;
  item.append(label, ' — ', reason);
  list.append(item);
 }
 if (!suggestions.length) list.replaceWith(document.createTextNode('No additional leads identified from the available data.'));
}

function renderSourceUsage(people, groups) {
 const table = document.getElementById('source-usage');
 const kinds = [...groups.keys()].sort();
 if (!kinds.length) {
  table.createTBody().insertRow().insertCell().textContent = 'No source types recorded in this profile.';
  return;
 }
 const byKind = kinds.map(kind => {
  const heading = document.createElement('th');
  heading.scope = 'col';
  heading.textContent = kind;
  table.tHead.rows[0].append(heading);
  const byPerson = new Map();
  for (const source of groups.get(kind)) {
   for (const id of source.people) {
    if (!byPerson.has(id)) byPerson.set(id, []);
    byPerson.get(id).push(source);
   }
  }
  return byPerson;
 });
 const generations = new Map();
 for (const person of people) {
  if (!generations.has(person.generation)) generations.set(person.generation, []);
  generations.get(person.generation).push(person);
 }
 const names = new Intl.Collator('pl');
 for (const generation of [...generations.keys()].sort((a, b) => (a || Infinity) - (b || Infinity))) {
  const members = generations.get(generation);
  members.sort((a, b) => names.compare(a.surname, b.surname) || names.compare(a.first, b.first) || a.id - b.id);
  const row = table.createTBody().insertRow();
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = generation ? `Generation ${generation}` : 'Unaligned';
  const details = table.createTBody();
  details.id = `usage-members-${generation || 'unaligned'}`;
  details.hidden = true;
  toggle.setAttribute('aria-controls', details.id);
  toggle.setAttribute('aria-expanded', 'false');
  rowHeading(row).append(toggle);
  for (const byPerson of byKind) {
   const covered = members.filter(person => byPerson.has(person.id)).length;
   const cell = row.insertCell();
   cell.textContent = `${covered} of ${members.length}`;
   cell.style.setProperty('--usage', covered / members.length * 0.48);
  }
  toggle.addEventListener('click', () => {
   if (!details.rows.length) {
    for (const person of members) {
     const individual = details.insertRow();
     individual.className = 'individual';
     const name = [person.first, person.surname].filter(Boolean).join(' ') || 'Name unknown';
     rowHeading(individual).textContent = `${name} · #${person.id}`;
     for (const byPerson of byKind) {
      const cell = individual.insertCell();
      const sources = byPerson.get(person.id);
      if (!sources) {
       cell.textContent = '0';
       continue;
      }
      cell.style.setProperty('--usage', '0.25');
      const disclosure = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = `${sources.length} source${sources.length === 1 ? '' : 's'}`;
      disclosure.append(summary);
      for (const source of sources) {
       disclosure.append(sourceEntry(source));
      }
      cell.append(disclosure);
     }
    }
   }
   details.hidden = !details.hidden;
   toggle.setAttribute('aria-expanded', String(!details.hidden));
  });
 }
 function rowHeading(row) {
  const heading = document.createElement('th');
  heading.scope = 'row';
  row.append(heading);
  return heading;
 }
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
