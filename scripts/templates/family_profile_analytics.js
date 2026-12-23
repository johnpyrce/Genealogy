function profileAnalytics(data) {
 const people = new Map(data.people.map(person => [person.id, person]));
 const byName = (a, b) => a.localeCompare(b, 'pl');
 const name = person => [person.first, person.surname].filter(Boolean).join(' ') || 'Name unknown';
 const yearBand = (value, width) => Math.floor(value / width) * width;
 const range = (start, width) => `${start}–${start + width - 1}`;
 const chart = (title, unit, note, topic, orientation = 'horizontal') =>
  ({title, unit, note, topic, orientation, bins: new Map()});
 const sizes = chart('Distribution of recorded family sizes', 'families', 'Family records with at least one recorded child.', 'families', 'vertical');
 const spans = chart('Child birth-year span within a family', 'families', 'Earliest to latest recorded child birth year in families with at least two dated children.', 'families');
 const gaps = chart('Recorded partner age gaps', 'pairs', 'Absolute difference between recorded birth years, counted once per partner pair.', 'families');
 const parentAges = chart('Parent age at child’s recorded birth', 'links', 'One observation per dated parent–child link. Age is the difference in recorded years.', 'families', 'vertical');
 const founders = chart('Founders with the most documented descendants', 'descendants', 'Up to 15 people without a recorded parent link. Select a bar to include the founder and their descendants.', 'names');
 const deaths = chart('Distribution of recorded ages at death', 'people', 'Death year minus birth year for people with both years recorded and in chronological order.', 'generations', 'vertical');
 const births = chart('Recorded births by decade', 'people', 'People with a recorded birth year.', 'generations', 'timeline');
 const surnames = chart('Largest family-name groups', 'people', 'Up to 15 recorded family-name groups.', 'names');
 const firstNames = chart('Top recorded first names', 'people', 'Up to 10 first names, using recorded spelling.', 'names');
 function add(target, key, label, ids) {
  if (!target.bins.has(key)) target.bins.set(key, {label, observations: []});
  target.bins.get(key).observations.push(ids);
 }

 const childrenByParent = new Map();
 const hasParent = new Set();
 const partnerPairs = new Set();
 for (const family of data.families) {
  const {parents, children} = family;
  const members = [...new Set([...parents, ...children])];
  if (children.length) add(sizes, children.length, String(children.length), members);
  const childYears = children.map(id => people.get(id).birth).filter(year => year !== null);
  if (childYears.length >= 2) {
   const band = Math.min(20, yearBand(Math.max(...childYears) - Math.min(...childYears), 5));
   add(spans, band, band === 20 ? '20+ years' : `${range(band, 5)} years`, members);
  }
  const pair = [...parents].sort((a, b) => a - b).join(' ');
  if (parents.length === 2 && !partnerPairs.has(pair)) {
   partnerPairs.add(pair);
   const [first, second] = parents.map(id => people.get(id).birth);
   if (first !== null && second !== null) {
    const band = yearBand(Math.abs(first - second), 2);
    add(gaps, band, `${range(band, 2)} years`, parents);
   }
  }
  for (const parent of parents) {
   if (!childrenByParent.has(parent)) childrenByParent.set(parent, new Set());
   const linkedChildren = childrenByParent.get(parent);
   for (const child of children) {
    if (linkedChildren.has(child)) continue;
    linkedChildren.add(child);
    hasParent.add(child);
    const start = people.get(parent).birth, end = people.get(child).birth;
    if (start === null || end === null || end < start) continue;
    const band = Math.min(40, Math.max(15, yearBand(end - start, 5)));
    add(parentAges, band, band === 15 ? 'Under 20' : band === 40 ? '40 and over' : range(band, 5), [parent, child]);
   }
  }
 }
 for (const person of data.people) {
  const {id, birth, death, first, group} = person;
  if (group && group !== 'Unknown') add(surnames, group, group, [id]);
  if (first) add(firstNames, first, first, [id]);
  if (birth !== null) {
   const decade = yearBand(birth, 10);
   add(births, decade, `${decade}s`, [id]);
   if (death !== null && death >= birth) {
    const band = yearBand(death - birth, 10);
    add(deaths, band, `${range(band, 10)} years`, [id]);
   }
  }
  if (hasParent.has(id) || !childrenByParent.get(id)?.size) continue;
  const visited = new Set([id]);
  const pending = [id];
  for (const ancestor of pending) {
   for (const child of childrenByParent.get(ancestor) ?? []) {
    if (visited.has(child)) continue;
    visited.add(child);
    pending.push(child);
   }
  }
  const label = birth === null ? name(person) : `${name(person)} (${birth})`;
  for (const child of pending.slice(1)) add(founders, id, label, [id, child]);
 }

 function binsFor(target, limit) {
  if (target === births && target.bins.size) {
   const decades = [...target.bins.keys()];
   const last = Math.max(...decades);
   for (let decade = Math.min(...decades); decade <= last; decade += 10) {
    if (!target.bins.has(decade)) target.bins.set(decade, {label:`${decade}s`, observations:[]});
   }
  }
  const bins = [...target.bins.entries()];
  bins.sort(limit
   ? ([, a], [, b]) => b.observations.length - a.observations.length || byName(a.label, b.label)
   : ([a], [b]) => a - b);
  return {...target, bins: bins.slice(0, limit).map(([, bin]) => bin)};
 }
 return [sizes, spans, gaps, parentAges, founders, deaths, births, surnames, firstNames]
  .map(target => binsFor(target, target === founders || target === surnames ? 15 : target === firstNames ? 10 : undefined));
}

// Rectangle coordinates stay in viewport space, as do the chart marks.
function installProfileBrush(container, onPick) {
 const brush = document.createElement('div');
 brush.className = 'linked-brush';
 brush.hidden = true;
 document.body.append(brush);
 let gesture = null, suppressClick = false;
 const hide = () => {
  for (const mark of container.querySelectorAll('.brush-preview')) mark.classList.remove('brush-preview');
  brush.hidden = true;
  gesture = null;
 };
 container.addEventListener('pointerdown', event => {
  suppressClick = false;
  if (event.button !== 0 || event.pointerType === 'touch' || gesture) return;
  gesture = {id:event.pointerId, x:event.clientX, y:event.clientY, moved:false, marks:[]};
 });
 window.addEventListener('pointermove', event => {
  if (gesture?.id !== event.pointerId) return;
  if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 5) return;
  gesture.moved = true;
  const limits = container.getBoundingClientRect();
  const x = Math.max(limits.left, Math.min(limits.right, event.clientX));
  const y = Math.max(limits.top, Math.min(limits.bottom, event.clientY));
  const bounds = {
   left: Math.min(gesture.x, x), top: Math.min(gesture.y, y),
   right: Math.max(gesture.x, x), bottom: Math.max(gesture.y, y),
  };
  Object.assign(brush.style, {left:`${bounds.left}px`, top:`${bounds.top}px`,
   width:`${bounds.right - bounds.left}px`, height:`${bounds.bottom - bounds.top}px`});
  brush.hidden = false;
  gesture.marks = [...container.querySelectorAll('[data-brush-ids]')].filter(mark => {
   const rect = mark.getBoundingClientRect();
   const hit = rect.width > 0 && rect.height > 0 && rect.left <= bounds.right &&
    rect.right >= bounds.left && rect.top <= bounds.bottom && rect.bottom >= bounds.top;
   mark.classList.toggle('brush-preview', hit);
   return hit;
  });
 });
 window.addEventListener('pointerup', event => {
  if (gesture?.id !== event.pointerId) return;
  const {marks, moved} = gesture;
  hide();
  if (!moved) return;
  suppressClick = true;
  if (marks.length) {
   const ids = new Set(marks.flatMap(mark => mark.dataset.brushIds.split(' ').map(Number)));
   onPick(ids, marks);
  }
 });
 window.addEventListener('pointercancel', event => { if (gesture?.id === event.pointerId) hide(); });
 window.addEventListener('blur', hide);
 container.addEventListener('click', event => {
  if (suppressClick && event.detail) {
   suppressClick = false;
   event.stopImmediatePropagation();
  }
 }, {capture:true});
}

function combineProfileSelection(prior, ids, mode) {
 if (prior === null || mode === 'replace') return ids;
 if (mode === 'add') return new Set([...prior, ...ids]);
 const keepMatches = mode === 'intersect';
 return new Set([...prior].filter(id => ids.has(id) === keepMatches));
}

function mountProfileAnalytics(data, onPick, onNamePick) {
 const chartRoot = document.getElementById('analytics-charts');
 const marks = [];
 const format = new Intl.NumberFormat();
 const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
 };
 const namesBody = document.getElementById('linked-names-body');
 const namesSearch = document.getElementById('linked-names-search');
 const compareText = new Intl.Collator('pl', {numeric: true}).compare;
 const compareNames = (a, b) => compareText(a.surname, b.surname) || compareText(a.first, b.first);
 const nameOf = p => [p.first, p.surname].filter(Boolean).join(' ') || 'Name unknown';
 const valueOf = {
  group: p => p.surname ? p.group : null,
  birth: p => p.birth,
  death: p => p.death,
  generation: p => p.generation || null,
  familysearch: p => p.familysearch_ids.join(', ') || null,
 };
 let selection = null, namesFilter, showAllNames = false, sortKey = 'name', sortDirection = 1;
 let visiblePeople = [];
 const exportScope = document.getElementById('people-export-scope');
 const exportCsv = document.getElementById('people-export-csv');
 const exportGedcom = document.getElementById('people-export-gedcom');
 const selectedPeople = () => data.people.filter(p => selection?.has(p.id)).sort(comparePeople);
 const exportPeople = () => {
  if (exportScope.value === 'all') return [...data.people].sort(comparePeople);
  if (exportScope.value === 'selected') return selectedPeople();
  return visiblePeople;
 };
 const displayValues = p => Object.entries(valueOf).map(([key, read]) =>
  String(read(p) ?? (key === 'generation' ? 'Unaligned' : '—')));
 function updateExport() {
  const [shown, chosen, all] = exportScope.options;
  shown.textContent = `People shown (${format.format(visiblePeople.length)})`;
  chosen.textContent = `Selected people (${format.format(selection?.size || 0)})`;
  all.textContent = `All people (${format.format(data.people.length)})`;
  chosen.disabled = !selection?.size;
  if (chosen.disabled && exportScope.value === 'selected') exportScope.value = 'shown';
  exportCsv.disabled = exportGedcom.disabled = !exportPeople().length;
 }
 exportScope.addEventListener('change', updateExport);
 exportCsv.addEventListener('click', () => {
  const headers = [...namesBody.closest('table').tHead.rows[0].cells].map(cell => cell.textContent.trim());
  const rows = exportPeople().map(p => [nameOf(p), ...displayValues(p)]);
  downloadProfileExport(profileCsv(headers, rows), 'csv', 'text/csv;charset=utf-8');
 });
 exportGedcom.addEventListener('click', () => {
  downloadProfileExport(profileGedcom(exportPeople(), data), 'ged', 'text/plain;charset=utf-8');
 });
 function comparePeople(a, b) {
  if (sortKey === 'name') return sortDirection * compareNames(a, b) || a.id - b.id;
  const left = valueOf[sortKey](a), right = valueOf[sortKey](b);
  if (left === null || right === null) return Number(left === null) - Number(right === null) || compareNames(a, b) || a.id - b.id;
  const order = typeof left === 'number' ? left - right : compareText(left, right);
  return sortDirection * order || compareNames(a, b) || a.id - b.id;
 }
 function updateNameRows() {
  for (const row of namesBody.rows) {
   const selected = Boolean(selection?.has(Number(row.dataset.nameId)));
   row.classList.toggle('is-selected', selected);
   row.querySelector('.linked-name-person').setAttribute('aria-pressed', String(selected));
  }
 }
 function renderNames() {
  const search = normalize(namesSearch.value.trim());
  const filtered = data.people.filter(p => (showAllNames || !namesFilter || namesFilter.has(p.id)) &&
   normalize(`${p.first} ${p.surname} ${p.group} ${p.familysearch_ids.join(' ')}`).includes(search)).sort(comparePeople);
  visiblePeople = filtered;
  updateExport();
  document.getElementById('linked-names-count').textContent = `${format.format(filtered.length)} of ${format.format(data.people.length)} people`;
  const rows = document.createDocumentFragment();
  const previousFocus = document.activeElement.closest('tr[data-name-id]')?.dataset.nameId;
  for (const p of filtered) {
   const row = make('tr');
   row.dataset.nameId = p.id;
   const button = make('button', nameOf(p), 'linked-name-person');
   button.type = 'button';
   const nameCell = make('th');
   nameCell.scope = 'row';
   nameCell.append(button);
   row.append(nameCell);
   for (const value of displayValues(p).slice(0, -1)) row.append(make('td', value));
   const familySearchId = valueOf.familysearch(p);
   const familySearchCell = make('td', p.familysearch_url ? '' : familySearchId || '');
   familySearchCell.append(familySearchAction(p, familySearchId));
   row.append(familySearchCell);
   rows.append(row);
  }
  namesBody.replaceChildren(rows);
  document.getElementById('linked-names-empty').hidden = filtered.length !== 0;
  updateNameRows();
  if (previousFocus) namesBody.querySelector(`tr[data-name-id="${previousFocus}"] button`)?.focus({preventScroll:true});
 }
 namesSearch.addEventListener('input', renderNames);
 for (const button of document.querySelectorAll('[data-name-sort]')) {
  button.addEventListener('click', () => {
   const key = button.dataset.nameSort;
   sortDirection = key === sortKey ? -sortDirection : 1;
   sortKey = key;
   button.closest('tr').querySelector('[aria-sort]')?.removeAttribute('aria-sort');
   button.closest('th').setAttribute('aria-sort', sortDirection === 1 ? 'ascending' : 'descending');
   renderNames();
  });
 }
 namesBody.addEventListener('click', event => {
  if (event.target.closest('a')) return;
  const row = event.target.closest('tr[data-name-id]');
  if (!row) return;
  const id = Number(row.dataset.nameId);
  if (event.ctrlKey || event.metaKey) {
   onNamePick(new Set([id]), selection?.has(id) ? 'subtract' : 'add');
  } else {
   onNamePick(new Set([id]));
  }
 });
 namesBody.addEventListener('keydown', event => {
  if (event.target.closest('a')) return;
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') return;
  event.preventDefault();
  onNamePick(new Set([...namesBody.rows].map(row => Number(row.dataset.nameId))), 'add');
 });
 const charts = profileAnalytics(data);
 const topics = [['generations', 'Generations and lifespans'], ['families', 'Families and parenthood'], ['names', 'Names and surnames']];
 for (const [topic, title] of topics) {
  const section = make('section', null, `linked-topic linked-topic--${topic}`);
  const heading = make('h2', title);
  heading.id = `analytics-topic-${topic}`;
  section.setAttribute('aria-labelledby', heading.id);
  const grid = make('div', null, 'linked-chart-grid');
  const topicCharts = charts.filter(chart => chart.topic === topic);
  // Lead with the time series and give its decade labels the full chart width.
  for (const chart of topicCharts.filter(chart => chart.orientation === 'timeline')) grid.append(renderChart(chart));
  for (const chart of topicCharts.filter(chart => chart.orientation !== 'timeline')) grid.append(renderChart(chart));
  section.append(heading, grid);
  chartRoot.append(section);
 }
 function renderChart(chart) {
  const panel = make('section', null, 'panel linked-chart-card');
  const vertical = chart.orientation !== 'horizontal';
  if (chart.orientation === 'timeline') panel.classList.add('linked-chart-card--wide');
  panel.append(make('h3', chart.title), make('p', chart.note, 'sub'));
  if (!chart.bins.length) {
   panel.append(make('p', 'No eligible records.', 'muted'));
   return panel;
  }
  const plot = make('div', null, 'linked-plot');
  if (vertical) plot.classList.add('linked-plot--vertical');
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-label', chart.title);
  const max = Math.max(...chart.bins.map(bin => bin.observations.length));
  for (const bin of chart.bins) {
   const label = `${bin.label} · ${format.format(bin.observations.length)} ${chart.unit}`;
   const ids = new Set(bin.observations.flat());
   const mark = make(ids.size ? 'button' : 'div', null, 'linked-mark');
   const bar = make('span', null, 'linked-track');
   const total = make('span', null, 'linked-total');
   const selected = make('span', null, 'linked-selected');
   total.style.setProperty('--bar-size', `${bin.observations.length * 100 / max}%`);
   bar.append(total, selected);
   const value = make('span', format.format(bin.observations.length), 'linked-value');
   mark.append(make('span', bin.label, 'linked-label'), bar, value);
   if (ids.size) {
    mark.type = 'button';
    mark.dataset.brushIds = [...ids].join(' ');
    mark.addEventListener('click', () => onPick(ids, `${chart.title} · ${bin.label}`));
    marks.push({mark, ids, label, selected, value, max, observations:bin.observations, unit:chart.unit});
   } else {
    mark.classList.add('linked-mark--empty');
    mark.dataset.chartLabel = label;
   }
   plot.append(mark);
  }
  installProfileBrush(plot, (ids, picked) => onPick(ids, `${chart.title} · ${picked.length} ${picked.length === 1 ? 'bar' : 'bars'}`));
  panel.append(plot);
  return panel;
 }
 return (ids, fromNames, mode) => {
  selection = ids;
  chartRoot.classList.toggle('has-selection', Boolean(ids));
  for (const {mark, ids:members, label, selected, value, max, observations, unit} of marks) {
   const count = ids ? observations.filter(observation => observation.some(id => ids.has(id))).length : 0;
   mark.dataset.chartLabel = ids ? `${label} · ${count} matching ${unit}` : label;
   mark.setAttribute('aria-label', mark.dataset.chartLabel);
   mark.setAttribute('aria-pressed', String(Boolean(ids && [...members].every(id => ids.has(id)))));
   selected.style.setProperty('--bar-size', `${count * 100 / max}%`);
   value.textContent = ids ? `${count}/${observations.length}` : format.format(observations.length);
  }
  const nextFilter = fromNames ? namesFilter : ids;
  const nextShowAll = mode !== 'replace';
  if (namesFilter !== nextFilter || showAllNames !== nextShowAll) {
   namesFilter = nextFilter;
   showAllNames = nextShowAll;
   renderNames();
  } else {
   updateNameRows();
   updateExport();
  }
 };
}
