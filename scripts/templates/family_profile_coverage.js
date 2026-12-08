function renderProfileCoverage(data, onPick) {
 const coverage = data.coverage;
 const element = id => document.getElementById(id);
 const sourcePicker = element('coverage-source-picker');
 const groups = element('coverage-groups');
 const make = (tag, content) => {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
 };
 function renderGroup(group) {
  const collapsible = group.title.startsWith('Other fields') || group.title.startsWith('Evidence') ||
   group.title === 'Event dates';
  const card = make(collapsible ? 'details' : 'section');
  card.className = 'coverage-group';
  card.append(make(collapsible ? 'summary' : 'h3', group.title));
  for (const row of group.rows) {
   const indices = row.eligible ?? group.records.map((_, index) => index);
   const total = indices.length;
   const count = row.values === null ? null : Object.keys(row.values).length;
   const actionable = count !== null && total > 0;
   const label = make(actionable ? 'button' : 'div');
   label.className = 'coverage-row';
   const amount = make('span', count === null ? 'Unavailable' : total
    ? `${count.toLocaleString()} of ${total.toLocaleString()} · ${Math.round(100 * count / total)}%`
    : 'No eligible records');
   amount.className = 'coverage-amount';
   const bar = make(actionable ? 'progress' : 'span');
   if (actionable) {
    bar.max = total;
    bar.value = count;
    bar.setAttribute('aria-hidden', 'true');
    label.type = 'button';
    const ids = new Set(indices.filter(i => row.values[i] !== undefined)
     .flatMap(i => group.records[i].person_ids));
    label.disabled = !ids.size;
    label.title = ids.size ? `Select people with ${row.label.toLowerCase()}` : 'No recorded people to select';
    label.addEventListener('click', () => onPick(ids, `Data coverage · ${row.label}`));
   }
   label.append(make('span', row.label), bar, amount);
   card.append(label);
  }
  return card;
 }

 function renderSource() {
  const source = coverage.sources[Number(sourcePicker.value)];
  element('coverage-source').textContent = data.gedcom
   ? `${source.label} · People and Families count records. Event dates and Places count recorded event entries.`
   : `${source.label} · Unavailable fields have no dedicated registry column.`;
  element('coverage-place-count').textContent =
   data.geography.source_counts[Number(sourcePicker.value)].toLocaleString();
  groups.replaceChildren(...source.groups.map(renderGroup));
 }

 coverage.sources.forEach(({label}, i) => sourcePicker.add(new Option(label, i)));
 element('coverage-source-control').hidden = coverage.sources.length === 1;
 sourcePicker.addEventListener('change', renderSource);
 renderSource();
}
