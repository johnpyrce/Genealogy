// A direction at the depth limit is still a boundary, even when no relatives are listed.
function extractionGraph(ids, families) {
 const graph = new Map(ids.map(id => [id, {parents:new Set(), children:new Set(), spouses:new Set()}]));
 for (const {parents, children} of families) {
  for (const parent of parents) {
   for (const partner of parents) if (partner !== parent) graph.get(parent).spouses.add(partner);
   for (const child of children) {
    graph.get(parent).children.add(child);
    graph.get(child).parents.add(parent);
   }
  }
 }
 return graph;
}

function extractionSlice(graph, root, settings) {
 const reached = new Set([root]);
 const directions = new Map();
 for (const direction of ['parents','children']) {
  const queue = [{id:root, remaining:settings[direction]}];
  const visited = new Set([root]);
  for (const {id, remaining} of queue) {
   if (!remaining) continue;
   directions.set(id + '/' + direction, remaining);
   if (direction === 'children' && settings.spouses) {
    directions.set(id + '/spouses', remaining);
    for (const spouse of graph.get(id).spouses) reached.add(spouse);
   }
   for (const next of graph.get(id)[direction]) {
    if (visited.has(next)) continue;
    visited.add(next);
    reached.add(next);
    queue.push({id:next, remaining:remaining - 1});
   }
  }
 }
 return {reached, directions};
}

function planExtractions(data, history, settings) {
 const graph = extractionGraph(data.people.map(person => person.id), data.families);
 const roots = new Map(data.people.filter(person => person.familysearch_url)
  .map(person => [person.familysearch_ids[0], person.id]));
 const sampled = new Set();
 const reports = new Map();
 const completed = [];
 for (const file of data.extractions) {
  const request = history[file.key];
  if (!request) continue;
  const root = roots.get(request.start);
  if (!file.people.includes(root)) continue;
  const local = extractionGraph(file.people, file.families);
  const slice = extractionSlice(local, root, {...request, spouses:settings.spouses});
  let discrepancies = 0;
  for (const key of slice.directions.keys()) {
   const [id, direction] = key.split('/');
   const known = graph.get(Number(id))[direction];
   if (known.size === local.get(Number(id))[direction].size) sampled.add(key);
   else discrepancies++;
  }
  reports.set(file.key, {root, extra:file.people.length - slice.reached.size, discrepancies});
  completed.push({...request, root});
 }
 const candidates = [];
 for (const [start, root] of roots) {
  const slice = extractionSlice(graph, root, settings);
  const gains = [...slice.directions].filter(([key]) => !sampled.has(key));
  if (!gains.length) continue;
  if (completed.some(prior => prior.root === root && prior.parents >= settings.parents &&
      prior.children >= settings.children)) continue;
  candidates.push({start, root, gains, overlap:slice.reached.size});
 }
 const ranks = [];
 const planned = new Set();
 while (ranks.length < 5) {
  let best;
  for (const candidate of candidates) {
   let count = 0, depth = 0;
   for (const [key, remaining] of candidate.gains) {
    if (planned.has(key)) continue;
    count++;
    depth += remaining;
   }
   if (!count) continue;
   if (!best || count > best.count || (count === best.count &&
       (depth > best.depth || (depth === best.depth && candidate.overlap < best.overlap)))) {
    best = {...candidate, count, depth};
   }
  }
  if (!best) break;
  best.additions = best.gains.filter(([key]) => !planned.has(key));
  for (const [key] of best.additions) planned.add(key);
  ranks.push(best);
 }
 return {sampled, ranks, reports};
}

function initExtractionPlanner(data, desktop) {
 const get = id => document.getElementById('planner-' + id);
 const people = new Map(data.people.map(person => [person.id, person]));
 const name = person => [person.first, person.surname].filter(Boolean).join(' ') || 'Unknown #' + person.id;
 const files = [...new Map(data.extractions.map(file => [file.key, file])).values()];
 const appearances = new Map();
 for (const file of files) {
  for (const id of file.people) appearances.set(id,(appearances.get(id) || 0) + 1);
 }
 const history = {};
 let pendingWrite = Promise.resolve();
 const forms = new Map();
 const directions = ['parents','children','spouses'];
 const storageKey = key => 'family-profile:planner:1:' + key;
 let colors = {};
 let result;
 const publish = () => {
  const graph = document.getElementById('relationship-graph');
  if (graph.hasAttribute('srcdoc')) graph.contentWindow.postMessage({type:'extraction-coverage', colors}, '*');
 };
 function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
 }
 function valid(file, request) {
  return request && ['parents','children'].every(key => Number.isInteger(request[key]) &&
   request[key] >= 0 && request[key] <= 100) && (request.parents || request.children) &&
   file.people.some(id => people.get(id).familysearch_url && people.get(id).familysearch_ids[0] === request.start);
 }
 function save(file, request) {
  if (request) history[file.key] = request;
  else delete history[file.key];
  if (desktop) {
   get('status').textContent = 'Saving…';
   pendingWrite = pendingWrite.then(() => window.pywebview.api.save_extraction(file.key, request))
    .then(() => { get('status').textContent = 'Saved on this Mac for this export.'; })
    .catch(() => { get('status').textContent = 'Could not save on this Mac. Export history before closing.'; });
  } else try {
   if (request) localStorage.setItem(storageKey(file.key), JSON.stringify(request));
   else localStorage.removeItem(storageKey(file.key));
   get('status').textContent = 'Saved locally for this export. Export history to reuse it in another viewer.';
  } catch {
   get('status').textContent = 'Storage unavailable. Export history before closing this profile.';
  }
  update();
 }
 function populate(file) {
  const form = forms.get(file.key);
  const request = history[file.key];
  for (const key of ['start','parents','children']) form.elements[key].value = request?.[key] ?? '';
 }
 for (const file of files) {
  const form = element('form','');
  form.className = 'controls request';
  form.innerHTML = `<strong></strong><label>Starting ID<input name="start" placeholder="XXXX-XXX" required></label>
   <label>Ancestors<input name="parents" type="number" min="0" max="100" required></label>
   <label>Descendants<input name="children" type="number" min="0" max="100" required></label>
   <button class="clear">Save</button><button type="button" class="clear">Clear</button>`;
  const choices = document.createElement('datalist');
  choices.id = 'planner-ids-' + file.key;
  for (const id of file.people) {
   const person = people.get(id);
   if (person.familysearch_url) choices.append(new Option(name(person),person.familysearch_ids[0]));
  }
  form.elements.start.setAttribute('list',choices.id);
  form.append(choices);
  form.querySelector('strong').append(file.label, element('small',''));
  forms.set(file.key, form);
  get('history').append(form);
  if (!desktop) try {
   const request = JSON.parse(localStorage.getItem(storageKey(file.key)));
   if (valid(file, request)) history[file.key] = request;
  } catch {
   get('status').textContent = 'Could not load local history. Restore a saved history file below.';
  }
  populate(file);
  form.onsubmit = event => {
   event.preventDefault();
   const request = {start:form.elements.start.value.trim().toUpperCase(),
    parents:form.elements.parents.valueAsNumber, children:form.elements.children.valueAsNumber};
   if (!valid(file,request)) {
    get('status').textContent = 'Use a unique FamilySearch ID in this file and at least one positive depth.';
    return;
   }
   save(file, request);
   populate(file);
  };
  form.querySelector('button[type=button]').onclick = () => {
   save(file, null);
   populate(file);
  };
 }
 if (desktop && files.length) {
  async function restore() {
   try {
    const saved = await window.pywebview.api.load_extractions(files.map(file => file.key));
    for (const file of files) {
     if (!valid(file,saved[file.key])) continue;
     history[file.key] = saved[file.key];
     populate(file);
    }
    update();
   } catch {
    get('status').textContent = 'Could not load saved history on this Mac.';
   } finally {
    get('history').inert = false;
    get('backup').inert = false;
   }
  }
  get('history').inert = true;
  get('backup').inert = true;
  if (window.pywebview?.api?.load_extractions) restore();
  else window.addEventListener('pywebviewready',restore,{once:true});
 }
 get('backup').hidden = !files.length;
 if (!files.length) {
  get('intro').textContent = 'The bundled tree has no import history. These suggestions use its recorded relationships. Open the original GEDCOM exports together to record their import settings.';
 }
 get('export').onclick = () => downloadProfileExport(JSON.stringify(history,null,2),'json','application/json','extraction-history');
 get('import').onchange = async event => {
  const input = event.target;
  if (!input.files.length) return;
  try {
   const backup = JSON.parse(await input.files[0].text());
   const matches = files.filter(file => valid(file,backup[file.key]));
   if (!matches.length) throw new Error();
   for (const file of matches) {
    const {start, parents, children} = backup[file.key];
    save(file, {start, parents, children});
    populate(file);
   }
   get('status').textContent += ' Restored ' + matches.length + ' matching exports.';
  } catch {
   get('status').textContent = 'No valid requests for these GEDCOM files could be restored.';
  }
  input.value = '';
 };
 function renderBoundaries() {
  const filter = get('filter').value;
  const body = get('boundaries');
  body.replaceChildren();
  for (const person of data.people) {
   const checked = direction => result.sampled.has(person.id + '/' + direction);
   if (filter === 'unknown' ? person.familysearch_url : checked(filter)) continue;
   const row = body.insertRow();
   row.insertCell().textContent = name(person);
   row.insertCell().textContent = person.familysearch_url ? person.familysearch_ids[0] : 'Unavailable';
   for (const direction of directions) {
    const state = checked(direction) ? 'sampled' : direction === 'spouses' && !get('spouses').checked ? 'unknown' : 'open';
    const badge = element('span', {sampled:'Estimated', unknown:'Unknown', open:'Open'}[state]);
    badge.className = 'boundary ' + state;
    row.insertCell().append(badge);
   }
  }
 }
 function update() {
  const settings = {parents:get('up').valueAsNumber, children:get('down').valueAsNumber, spouses:get('spouses').checked};
  if (![get('up'),get('down')].every(input => input.checkValidity())) {
   get('message').textContent = 'Enter whole depths from 0 to 100 to refresh the plan.';
   get('ranks').replaceChildren();
   return;
  }
  result = planExtractions(data, history, settings);
  const {sampled, ranks, reports} = result;
  for (const file of files) {
   const report = reports.get(file.key);
   const detail = report ? name(people.get(report.root)) +
    ' · ' + report.extra + ' outside slice · ' + report.discrepancies + ' incomplete directions' : 'Import settings unknown';
   const shared = file.people.filter(id => appearances.get(id) > 1).length;
   const overlap = files.length > 1 ? shared + ' shared with other exports · ' : '';
   forms.get(file.key).querySelector('small').textContent = file.people.length + ' people · ' + overlap + detail;
  }
  const stats = get('stats');
  stats.replaceChildren();
  const duplicates = files.reduce((total,file) => total + file.people.length,0) - appearances.size;
  const counts = [['People',people.size],['Requests logged',reports.size],['Duplicate records merged',duplicates]];
  for (const direction of directions) {
   const open = data.people.filter(person => !sampled.has(person.id + '/' + direction)).length;
   counts.push([direction === 'spouses' && !settings.spouses ? 'Spouses unknown' : 'Open ' + direction, open]);
  }
  for (const [label,count] of counts) {
   const stat = element('div','');
   stat.className = 'stat';
   stat.append(element('strong',count),element('span',label));
   stats.append(stat);
  }
  get('message').textContent = !data.people.some(person => person.familysearch_url)
   ? 'No unique FamilySearch IDs available. Include FamilySearch IDs in the GEDCOM export.'
   : !ranks.length ? 'No additional boundaries reachable with these settings. Check unknown IDs and other directions.'
   : 'Start with the first suggestion. Open the new export alongside the previous files and save its settings to rerank.';
  const body = get('ranks');
  body.replaceChildren();
  for (const candidate of ranks) {
   const row = body.insertRow();
   for (const value of [name(people.get(candidate.root)),candidate.start,settings.parents + ' / ' + settings.children]) {
    row.insertCell().textContent = value;
   }
   const reason = element('details','');
   reason.style.margin = '0';
   reason.append(element('summary',candidate.count + ' additional'));
   for (const direction of directions) {
    const total = candidate.additions.filter(([key]) => key.endsWith('/' + direction)).length;
    if (total) reason.append(element('div',total + ' ' + direction));
   }
   row.insertCell().append(reason);
   row.insertCell().textContent = candidate.overlap;
   const copy = element('button','Copy ID');
   copy.className = 'clear';
   copy.onclick = async () => {
    try {
     await navigator.clipboard.writeText(candidate.start);
     copy.textContent = 'Copied';
    } catch {
     const range = document.createRange();
     range.selectNodeContents(row.cells[1]);
     window.getSelection().removeAllRanges();
     window.getSelection().addRange(range);
     if (document.execCommand('copy')) copy.textContent = 'Copied';
     else get('message').textContent = 'ID selected. Use Copy to put it on the clipboard.';
    }
   };
   row.insertCell().append(copy);
  }
  colors = {};
  for (const person of data.people) {
   const count = directions.filter(direction => sampled.has(person.id + '/' + direction)).length;
   colors[person.id] = !person.familysearch_url ? 'unknown' : count === 3 ? 'sampled' : count ? 'partial' : 'open';
  }
  for (const candidate of ranks) colors[candidate.root] = 'recommended';
  renderBoundaries();
  publish();
 }
 for (const key of ['up','down','spouses']) get(key).onchange = update;
 get('filter').onchange = renderBoundaries;
 update();
 return {publish};
}
