function renderProfileGeography(data, onPick) {
 const chart = document.getElementById('geography-map');
 const trail = document.getElementById('geography-trail');
 const summary = document.getElementById('geography-summary');
 const dialog = document.getElementById('geography-details');
 const eventList = document.getElementById('geography-events');
 const selectEvents = document.getElementById('geography-select-events');
 const sources = data.coverage.sources;
 const make = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
 };
 const plural = (count, singular, pluralName = singular + 's') =>
  `${count.toLocaleString()} ${count === 1 ? singular : pluralName}`;
 const root = {name:'All locations', children:new Map(), count:0, entries:[]};
 for (const {path, entries} of data.geography.places) {
  let node = root;
  node.count += entries.length;
  for (const name of path) {
   if (!node.children.has(name)) {
    node.children.set(name, {name, parent:node, count:0, children:new Map(), entries:[]});
   }
   node = node.children.get(name);
   node.count += entries.length;
  }
  node.entries = entries;
 }
 if (!root.count) {
  summary.textContent = 'No geographical locations are recorded in this view.';
  chart.hidden = true;
  trail.hidden = true;
  return () => {};
 }

 const colors = ['#d6e5d8', '#dce6ef', '#f0e3c5', '#e9ddd5', '#e8e0ef'];
 let visibleTiles;
 let selection = null;

 function linkPeople(node) {
  node.directIds = new Set(node.entries.flatMap(([source, event]) => sources[source].events[event].person_ids));
  node.people = new Set(node.directIds);
  for (const child of node.children.values()) {
   linkPeople(child);
   for (const id of child.people) node.people.add(id);
  }
 }
 linkPeople(root);

 function placePath(node) {
  const path = [];
  for (let current = node; current !== root; current = current.parent) path.push(current.name);
  return path.join(', ');
 }

 function showLocation(node, button) {
  document.getElementById('geography-detail-title').textContent = placePath(node);
  document.getElementById('geography-detail-count').textContent = plural(node.entries.length, 'event entry', 'event entries');
  const rows = node.entries.map(([sourceIndex, eventIndex, variants], index) => {
   const source = sources[sourceIndex];
   const event = source.events[eventIndex];
   const row = document.createElement('li');
   const label = make('label', '');
   const checkbox = make('input', '');
   checkbox.type = 'checkbox';
   checkbox.value = index;
   checkbox.disabled = !event.person_ids.length;
   label.append(checkbox, make('strong', event.name));
   row.append(label, make('span',
    [event.event, event.date, event.reference, sources.length > 1 ? source.label : ''].filter(Boolean).join(' · ')),
    make('small', [...variants, event.coordinates].filter(Boolean).join(' · ')));
   return row;
  });
  eventList.replaceChildren(...rows);
  selectEvents.disabled = true;
  selectEvents.onclick = () => {
   const people = new Set([...eventList.querySelectorAll('input:checked')].flatMap(checkbox => {
    const [source, event] = node.entries[Number(checkbox.value)];
    return sources[source].events[event].person_ids;
   }));
   onPick(people, `Geography · ${placePath(node)}`);
   dialog.close();
  };
  dialog.addEventListener('close', () => button.focus(), {once:true});
  dialog.showModal();
 }
 eventList.addEventListener('change', () => {
  selectEvents.disabled = !eventList.querySelector('input:checked');
 });

 function render(node, moveFocus = false) {
  const ancestors = [];
  for (let current = node; current; current = current.parent) ancestors.unshift(current);
  trail.replaceChildren(...ancestors.map(ancestor => {
   if (ancestor === node) {
    const label = make('strong', ancestor.name);
    label.tabIndex = -1;
    label.setAttribute('aria-current', 'location');
    return label;
   }
   const button = make('button', ancestor.name);
   button.type = 'button';
   button.addEventListener('click', () => render(ancestor, true));
   return button;
  }));
  summary.textContent = node === root
   ? `${plural(data.geography.places.length, 'location')} · ${plural(node.count, 'event–location entry', 'event–location entries')}`
   : plural(node.count, 'event–location entry', 'event–location entries');
  chart.replaceChildren();
  visibleTiles = renderTiles(node, chart);
  positionTiles();
  updateSelection(selection);
  if (moveFocus) trail.lastElementChild.focus();
 }

 function renderTiles(node, container, regionColor) {
  const tiles = [...node.children.values()].map(child => ({name:child.name, count:child.count, node:child}));
  if (node.entries.length) {
   tiles.push({name:`Recorded in ${node.name}`, count:node.entries.length, node, direct:true});
  }
  tiles.sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
  for (const [index, tile] of tiles.entries()) {
   const color = regionColor ?? colors[index % colors.length];
   const region = !tile.direct && tile.node.children.size > 0;
   const box = make('div', '');
   box.className = region ? 'geography-tile geography-region' : 'geography-tile geography-place';
   box.style.setProperty('--place-color', color);

   const controls = make('div', '');
   controls.className = 'geography-tile-controls';
   const button = make('button', '');
   button.type = 'button';
   button.className = 'geography-select';
   tile.people = region ? tile.node.people : tile.node.directIds;
   tile.select = button;
   button.disabled = !tile.people.size;
   const count = plural(tile.count, 'entry', 'entries');
   button.title = `${placePath(tile.node)} · ${count}`;
   button.setAttribute('aria-label', `Select people · ${tile.name} · ${count}`);
   button.append(make('strong', tile.name), make('span', tile.count.toLocaleString()));
   button.addEventListener('click', () => onPick(tile.people, `Geography · ${placePath(tile.node)}`, {toggle:true}));
   const action = make('button', region ? '↗' : '⋯');
   action.type = 'button';
   action.className = 'geography-action';
   action.title = `${region ? 'Zoom in on' : 'View events in'} ${placePath(tile.node)}`;
   action.setAttribute('aria-label', action.title);
   action.addEventListener('click', () => region ? render(tile.node, true) : showLocation(tile.node, action));
   controls.append(button, action);
   box.append(controls);
   tile.box = box;
   container.append(box);
   if (region) {
    const subdivisions = make('div', '');
    subdivisions.className = 'geography-subdivisions';
    box.append(subdivisions);
    tile.children = renderTiles(tile.node, subdivisions, color);
   }
  }
  return tiles;
 }

 function positionTiles() {
  if (chart.clientWidth && chart.clientHeight) {
   layoutTreemap(visibleTiles, 0, 0, chart.clientWidth, chart.clientHeight);
  }
 }

 function updateSelection(ids) {
  selection = ids;
  chart.classList.toggle('has-selection', ids !== null);
  function updateTiles(tiles) {
   for (const tile of tiles) {
    const matches = ids === null ? 0 : [...tile.people].filter(id => ids.has(id)).length;
    const pressed = matches === 0 ? 'false' : matches === tile.people.size ? 'true' : 'mixed';
    tile.select.setAttribute('aria-pressed', pressed);
    if (tile.children) updateTiles(tile.children);
   }
  }
  updateTiles(visibleTiles);
 }

 render(root);
 new ResizeObserver(positionTiles).observe(chart);
 return updateSelection;
}

// Split each rectangle near half its weight along the longer axis.
function layoutTreemap(tiles, x, y, width, height) {
 if (tiles.length === 1) {
  const [tile] = tiles;
  const {style} = tile.box;
  Object.assign(style, {left:`${x}px`, top:`${y}px`, width:`${width}px`, height:`${height}px`});
  if (tile.children) {
   const header = Math.min(24, height / 3);
   const gutter = Math.min(3, width / 12, height / 12);
   style.setProperty('--region-header', `${header}px`);
   style.setProperty('--tile-inset', `${gutter}px`);
   layoutTreemap(tile.children, 0, 0, width - 2*gutter, height - header - gutter);
  }
  return;
 }
 const total = tiles.reduce((sum, tile) => sum + tile.count, 0);
 let split = 1, share = tiles[0].count;
 while (split < tiles.length - 1 && share + tiles[split].count / 2 < total / 2) {
  share += tiles[split++].count;
 }
 const fraction = share / total;
 const left = tiles.slice(0, split), right = tiles.slice(split);
 if (width >= height) {
  const size = width * fraction;
  layoutTreemap(left, x, y, size, height);
  layoutTreemap(right, x+size, y, width-size, height);
 } else {
  const size = height * fraction;
  layoutTreemap(left, x, y, width, size);
  layoutTreemap(right, x, y+size, width, height-size);
 }
}
