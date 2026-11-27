function profileAnalytics(data) {
 const people = new Map(data.people.map(person => [person.id, person]));
 const byName = (a, b) => a.localeCompare(b, 'pl');
 const name = person => [person.first, person.surname].filter(Boolean).join(' ') || 'Name unknown';
 const yearBand = (value, width) => Math.floor(value / width) * width;
 const range = (start, width) => `${start}–${start + width - 1}`;
 const chart = (title, unit, note) => ({title, unit, note, bins: new Map()});
 const sizes = chart('Distribution of recorded family sizes', 'families', 'Family records with at least one recorded child.');
 const spans = chart('Child birth-year span within a family', 'families', 'Earliest to latest recorded child birth year in families with at least two dated children.');
 const gaps = chart('Recorded partner age gaps', 'pairs', 'Absolute difference between recorded birth years, counted once per partner pair.');
 const parentAges = chart('Parent age at child’s recorded birth', 'links', 'One observation per dated parent–child link. Age is the difference in recorded years.');
 const founders = chart('Founders with the most documented descendants', 'descendants', 'Up to 15 people without a recorded parent link. Select a bar to include the founder and their descendants.');
 const deaths = chart('Distribution of recorded ages at death', 'people', 'Death year minus birth year for people with both years recorded and in chronological order.');
 const births = chart('Recorded births by decade', 'people', 'People with a recorded birth year.');
 const surnames = chart('Largest family-name groups', 'people', 'Up to 15 recorded family-name groups.');
 const firstNames = chart('Top recorded first names', 'people', 'Up to 10 first names, using recorded spelling.');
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

function mountProfileAnalytics(data, onPick) {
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
 const orderedPeople = [...data.people].sort((a, b) =>
  a.surname.localeCompare(b.surname, 'pl') || a.first.localeCompare(b.first, 'pl') || a.id - b.id);
 let selection = null;
 function renderNames() {
  const search = normalize(namesSearch.value.trim());
  const filtered = orderedPeople.filter(p => (!selection || selection.has(p.id)) &&
   normalize(`${p.first} ${p.surname} ${p.group}`).includes(search));
  document.getElementById('linked-names-count').textContent = `${format.format(filtered.length)} of ${format.format(data.people.length)} people`;
  const rows = document.createDocumentFragment();
  for (const p of filtered) {
   const row = make('tr');
   row.append(make('th', [p.first, p.surname].filter(Boolean).join(' ') || 'Name unknown'));
   row.firstChild.scope = 'row';
   for (const value of [p.surname ? p.group : '—', p.birth ?? '—', p.death ?? '—',
    p.generation || 'Unaligned', p.reference ?? String(p.id)]) row.append(make('td', String(value)));
   rows.append(row);
  }
  namesBody.replaceChildren(rows);
  document.getElementById('linked-names-empty').hidden = filtered.length !== 0;
 }
 namesSearch.addEventListener('input', renderNames);
 for (const chart of profileAnalytics(data)) {
  const panel = make('section', null, 'panel linked-chart-card');
  panel.append(make('h3', chart.title), make('p', chart.note, 'sub'));
  if (!chart.bins.length) {
   panel.append(make('p', 'No eligible records.', 'muted'));
   chartRoot.append(panel);
   continue;
  }
  const plot = make('div', null, 'linked-plot');
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-label', chart.title);
  const max = Math.max(...chart.bins.map(bin => bin.observations.length));
  for (const bin of chart.bins) {
   const label = `${bin.label} · ${format.format(bin.observations.length)} ${chart.unit}`;
   const ids = new Set(bin.observations.flat());
   const mark = make('button', null, 'linked-mark');
   mark.type = 'button';
   mark.dataset.brushIds = [...ids].join(' ');
   const bar = make('span', null, 'linked-track');
   const total = make('span', null, 'linked-total');
   const selected = make('span', null, 'linked-selected');
   total.style.width = `${bin.observations.length * 100 / max}%`;
   bar.append(total, selected);
   const value = make('span', format.format(bin.observations.length), 'linked-value');
   mark.append(make('span', bin.label), bar, value);
   mark.addEventListener('click', () => onPick(ids, `${chart.title} · ${bin.label}`, true));
   marks.push({mark, ids, label, selected, value, max, observations:bin.observations, unit:chart.unit});
   plot.append(mark);
  }
  installProfileBrush(plot, (ids, picked) => onPick(ids, `${chart.title} · ${picked.length} ${picked.length === 1 ? 'bar' : 'bars'}`));
  panel.append(plot);
  chartRoot.append(panel);
 }
 return ids => {
  selection = ids;
  for (const {mark, ids:members, label, selected, value, max, observations, unit} of marks) {
   const count = ids ? observations.filter(observation => observation.some(id => ids.has(id))).length : 0;
   mark.dataset.chartLabel = ids ? `${label} · ${count} matching ${unit}` : label;
   mark.setAttribute('aria-label', mark.dataset.chartLabel);
   mark.setAttribute('aria-pressed', String(Boolean(ids && [...members].every(id => ids.has(id)))));
   mark.classList.toggle('linked-no-match', Boolean(ids && !count));
   selected.style.width = `${count * 100 / max}%`;
   value.textContent = ids ? `${count}/${observations.length}` : format.format(observations.length);
  }
  renderNames();
 };
}
