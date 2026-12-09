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
