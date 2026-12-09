function packSpouseRows(rows, partners) {
 const byPerson = new Map();
 for (const row of rows) {
  row.members.forEach((id, column) => byPerson.set(id, {row, column}));
 }
 const placed = new Set();
 const blocks = [];
 for (const root of rows) {
  if (placed.has(root)) continue;
  const block = {rows: [], minX: 0, maxX: 0, minZ: 0, maxZ: 0};
  const occupied = new Map();
  function place(row, x, z) {
   const end = x + row.members.length - 1;
   if (!occupied.has(z)) occupied.set(z, []);
   occupied.get(z).push({start: x, end});
   placed.add(row);
   block.rows.push({row, x, z});
   block.minX = Math.min(block.minX, x);
   block.maxX = Math.max(block.maxX, end);
   block.minZ = Math.min(block.minZ, z);
   block.maxZ = Math.max(block.maxZ, z);
  }
  place(root, 0, 0);
  // Walk between spouse-linked rows. Align each new row with the spouse's
  // column, and take the nearest depth where the sibling row fits.
  for (let i = 0; i < block.rows.length; i++) {
   const {row, x, z} = block.rows[i];
   row.members.forEach((id, column) => {
    for (const partner of partners.get(id) || []) {
     const other = byPerson.get(partner);
     if (!other || placed.has(other.row)) continue;
     const start = x + column - other.column;
     const end = start + other.row.members.length - 1;
     for (let step = 1; ; step++) {
      const depth = z + (step % 2 ? 1 : -1) * Math.ceil(step / 2);
      if ((occupied.get(depth) || []).some(row => start <= row.end && end >= row.start)) continue;
      place(other.row, start, depth);
      break;
     }
    }
   });
  }
  blocks.push(block);
 }
 return blocks;
}

function layoutGenerationLayers(people, families) {
 const positions = new Map();
 const tiers = new Map();
 const birthFamily = new Map();
 const partners = new Map();
 for (const person of people) {
  const generation = person.component_generation;
  if (!tiers.has(generation)) tiers.set(generation, []);
  tiers.get(generation).push(person.id);
 }
 for (const family of families) {
  for (const child of family.children) {
   if (!birthFamily.has(child)) birthFamily.set(child, family);
  }
  if (family.parents.length === 2) {
   const [a, b] = family.parents;
   if (!partners.has(a)) partners.set(a, []);
   if (!partners.has(b)) partners.set(b, []);
   partners.get(a).push(b);
   partners.get(b).push(a);
  }
 }

 const layers = [];
 const generations = [...tiers.keys()].sort((a, b) => a - b);
 const levelGap = 120;
 const personGap = 34;
 const spouseGap = 30;
 const depthGap = 68;
 for (const generation of generations) {
  const ids = tiers.get(generation);
  const groups = [];
  const groupByFamily = new Map();
  // Keep each group of recorded siblings together and use the parent position
  // to order its branch on the next plane.
  for (const id of ids) {
   const birth = birthFamily.get(id);
   if (!birth) continue;
   if (!groupByFamily.has(birth.id)) {
    const parents = birth.parents.map(parent => positions.get(parent)).filter(Boolean);
    const group = {
     members: [],
     parentX: parents.reduce((sum, p) => sum + p.x, 0) / (parents.length || 1),
     parentZ: parents.reduce((sum, p) => sum + p.z, 0) / (parents.length || 1),
    };
    groupByFamily.set(birth.id, group);
    groups.push(group);
   }
   groupByFamily.get(birth.id).members.push(id);
  }
  for (const id of ids) {
   if (!birthFamily.has(id)) groups.push({members: [id], parentX: 0, parentZ: 0});
  }
  groups.sort((a, b) => a.parentZ - b.parentZ || a.parentX - b.parentX || a.members[0] - b.members[0]);

  const blocks = packSpouseRows(groups, partners);
  const blocksPerLane = Math.ceil(blocks.length / Math.ceil(Math.sqrt(blocks.length)));
  const lanes = [];
  for (let start = 0; start < blocks.length; start += blocksPerLane) {
   const items = blocks.slice(start, start + blocksPerLane);
   const width = items.reduce((sum, block) => sum + (block.maxX - block.minX + 2) * personGap, -2 * personGap);
   const depth = Math.max(...items.map(block => (block.maxZ - block.minZ) * spouseGap));
   lanes.push({items, width, depth});
  }
  const totalDepth = lanes.reduce((sum, lane) => sum + lane.depth + depthGap, -depthGap);
  const y = ((generations.length + 1) / 2 - generation) * levelGap;
  let laneZ = -totalDepth / 2;
  for (const lane of lanes) {
   let blockX = -lane.width / 2;
   for (const block of lane.items) {
    const blockZ = laneZ + lane.depth / 2 - (block.minZ + block.maxZ) * spouseGap / 2;
    for (const {row, x, z} of block.rows) {
     row.members.forEach((id, column) => {
      positions.set(id, {id, x: blockX + (x - block.minX + column) * personGap, y, z: blockZ + z * spouseGap});
     });
    }
    blockX += (block.maxX - block.minX + 2) * personGap;
   }
   laneZ += lane.depth + depthGap;
  }
  const halfWidth = Math.max(52, ...lanes.map(lane => lane.width / 2 + 30));
  const halfDepth = Math.max(46, totalDepth / 2 + 30);
  layers.push({generation, y, halfWidth, halfDepth});
 }

 return {positions, layers, links:generationFamilyLinks(positions, families)};
}

function generationFamilyLinks(positions, families) {
 const links = [];
 for (const family of families) {
  const parents = family.parents.map(id => positions.get(id)).filter(Boolean);
  const children = family.children.map(id => positions.get(id)).filter(Boolean);
  if (!parents.length) continue;
  const [first, second] = parents;
  const origin = second ? {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2, z: (first.z + second.z) / 2} : first;
  if (second) links.push({from: first, to: second, ids: family.parents, children: family.children});
  for (const child of children) links.push({from: origin, to: child, ids: [...family.parents, child.id]});
 }
 return links;
}

function rankedSurnames(people) {
 const counts = new Map();
 for (const {group} of people) counts.set(group, (counts.get(group) || 0) + 1);
 return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, 'pl'));
}

function separateProjectedNodes(points, width, height, gap) {
 const margin = 7;
 const inside = (x, y) => x >= margin && y >= margin && x <= width - margin && y <= height - margin;
 const occupied = new Map();
 const cell = (x, y) => `${x},${y}`;
 function available(x, y) {
  if (!inside(x, y)) return false;
  const col = Math.floor(x / gap), row = Math.floor(y / gap);
  for (let dy = -1; dy <= 1; dy++) {
   for (let dx = -1; dx <= 1; dx++) {
    const nearby = occupied.get(cell(col + dx, row + dy)) || [];
    if (nearby.some(p => Math.hypot(p.x - x, p.y - y) < gap)) return false;
   }
  }
  return true;
 }
 const step = gap / 2;
 const maxRing = Math.ceil(Math.max(width, height) / step);
 return points.map(point => {
  const {x, y} = point;
  const displayed = {...point, anchorX: x, anchorY: y};
  // Zoomed-in views can extend beyond the canvas. Keep those positions so
  // the points enter the view in their proper place when zooming out.
  if (!inside(x, y)) return displayed;
  for (let ring = 1; !available(displayed.x, displayed.y) && ring <= maxRing; ring++) {
   let best = Infinity;
   for (let dy = -ring; dy <= ring; dy++) {
    for (let dx = -ring; dx <= ring; dx++) {
     if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
     const distance = dx * dx + dy * dy;
     if (distance >= best || !available(x + dx * step, y + dy * step)) continue;
     best = distance;
     displayed.x = x + dx * step;
     displayed.y = y + dy * step;
    }
   }
  }
  const key = cell(Math.floor(displayed.x / gap), Math.floor(displayed.y / gap));
  if (!occupied.has(key)) occupied.set(key, []);
  occupied.get(key).push(displayed);
  return displayed;
 });
}

// Breadth-first traversal groups shared ancestors at their nearest distance and
// retains each recorded connection, including routes through another branch.
function traceGenerations(start, adjacent) {
 const distance = new Map([[start, 0]]);
 const reverse = new Map();
 const queue = [start];
 for (let i = 0; i < queue.length; i++) {
  const child = queue[i];
  for (const parent of adjacent.get(child) || []) {
   if (!reverse.has(parent)) reverse.set(parent, new Set());
   reverse.get(parent).add(child);
   if (distance.has(parent)) continue;
   distance.set(parent, distance.get(child) + 1);
   queue.push(parent);
  }
 }
 return {distance, reverse};
}

function initGenerationLayers(data, onPick) {
 let circular = false;
 const canvas = document.getElementById('layers-canvas');
 const ctx = canvas.getContext('2d');
 const summary = document.getElementById('layers-summary');
 if (!ctx) {
  summary.textContent = 'This browser could not draw the generation layers.';
  return;
 }
 const tree = document.getElementById('layers-tree');
 const person = document.getElementById('layers-person');
 const search = document.getElementById('layers-person-search');
 const searchStatus = document.getElementById('layers-search-status');
 const downloadMenu = document.getElementById('layers-download');
 const downloadOptions = [...downloadMenu.querySelectorAll('[data-format]')];
 let searchablePeople = [], searchMatches = [], searchIndex = -1;
 const detail = document.getElementById('layers-person-detail');
 const relatives = document.getElementById('layers-relatives');
 const back = document.getElementById('layers-back');
 const history = [];
 let marked = new Set();
 const legend = document.getElementById('layers-surnames');
 const issuesButton = document.getElementById('layers-issues-open');
 const issuesDialog = document.getElementById('layers-isolated');
 const isolatedList = document.getElementById('layers-isolated-list');
 const unplacedList = document.getElementById('layers-unplaced-list');
 const toolbarActions = document.getElementById('layers-toolbar-actions');
 const viewportControls = document.getElementById('layers-viewport-controls');
 const home = document.getElementById('layers-home');
 const zoomOut = document.getElementById('layers-zoom-out');
 const zoomIn = document.getElementById('layers-zoom-in');
 const reset = document.getElementById('layers-reset');
 const generationsButton = document.getElementById('layers-generations-open');
 const generationList = document.getElementById('layers-generation-list');
 const generationInputs = new Map();
 const hiddenGenerations = new Set();
 const mutedLineages = new Set();
 generationsButton.addEventListener('click', () => document.getElementById('layers-generations').showModal());
 const components = new Map();
 const byId = new Map(data.people.map(p => [p.id, p]));
 const ancestorToggle = document.getElementById('layers-ancestors');
 const parentIndex = lineageParentIndex(data.families, byId);
 const {origins, founders, colors: lineageColors, labels: lineageLabels} = circularLineages(data.people, data.segments, data.families, parentIndex);
 const instructions = document.getElementById('layers-instructions');
 const layerInstructions = instructions.textContent;
 let ancestry = null, branch = null, pinned = null, branchTip = null;
 const name = p => [p.first, p.surname].filter(Boolean).join(' ') || 'Name unknown';
 const palette = [
  '#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e9ad00', '#67419a',
  '#56b4e9', '#96352b', '#78a22f', '#e98662', '#333b78', '#04b7b0',
  '#8c632d', '#ad3e85', '#476b35', '#ac91d2', '#20545a', '#c78737',
 ];
 const surnameColors = new Map(rankedSurnames(data.people).filter(group => group !== 'Unknown').map((group, index) =>
  [group, palette[index % palette.length]]));
 const surnameColor = group => surnameColors.get(group) ?? '#697574';

 function surnameKey(group, label) {
  const item = document.createElement('span');
  const swatch = document.createElement('span');
  swatch.className = 'layers-surname-swatch';
  swatch.style.backgroundColor = surnameColor(group);
  item.append(swatch, label);
  return item;
 }
 for (const p of data.people) {
  if (!components.has(p.component)) components.set(p.component, []);
  components.get(p.component).push(p);
 }
 const isIsolated = p => components.get(p.component).length === 1;
 const isolated = data.people.filter(isIsolated);
 issuesButton.textContent = isolated.length === 1 ? 'Data issue (1)' : `Data issues (${isolated.length})`;
 issuesButton.addEventListener('click', () => issuesDialog.showModal());
 const unplaced = data.people.filter(p => !isIsolated(p) && !p.component_generation);
 const trees = [...components.entries()]
  .filter(([, members]) => members.length > 1 && members[0].component_generation > 0)
  .sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
 tree.add(new Option('All people', ''));
 for (const [id, members] of trees) {
  const first = members.find(p => p.component_generation === 1);
  tree.add(new Option(`${name(first)} · ${members.length} people`, id));
 }
 document.getElementById('layers-tree-control').hidden = trees.length < 2;
 const unplacedButtons = new Map();
 for (const [list, people] of [[isolatedList, isolated], [unplacedList, unplaced]]) {
  for (const p of people) {
   const button = document.createElement('button');
   button.type = 'button';
   button.title = `Show family details for ${name(p)}`;
   button.append(surnameKey(p.group, name(p)));
   button.addEventListener('click', () => {
    selectPerson(p.id);
    if (ancestry) publishPersonSelection(p.id);
    if (list === isolatedList) {
     issuesDialog.close();
     detail.focus();
    }
   });
   list.append(button);
   unplacedButtons.set(p.id, button);
  }
 }
 function generationLabel(p, prefix) {
  if (isIsolated(p)) return 'No recorded family connections';
  return p.component_generation ? `${prefix} ${p.component_generation}` : 'Generation unknown';
 }

 const defaultYaw = -0.46;
 const defaultPitch = 0.29;
 const minZoom = 0.65;
 const maxZoom = 2.5;
 let yaw = defaultYaw, pitch = defaultPitch, zoom = 1;
 let panX = 0, panY = 0;
 let scene, selected = null, hovered = null, drag = null;
 let linkedSelection = null, brush = null;
 let displayed = [], displayedFamilies = [];
 let hoveredFamily = null, selectedFamily = null;
 let generationLabels = [];
 let scheduled = false;
 function requestDraw() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
   scheduled = false;
   draw();
  });
 }
 function corners(layer) {
  const {y, halfWidth: x, halfDepth: z} = layer;
  return [{x:-x,y,z:-z}, {x,y,z:-z}, {x,y,z}, {x:-x,y,z}];
 }
 let radius, bounds, fit, markerLayout;
 function projector(angle, tilt) {
  const cosYaw = Math.cos(angle), sinYaw = Math.sin(angle);
  const cosPitch = Math.cos(tilt), sinPitch = Math.sin(tilt);
  const distance = 5 * radius;
  return point => {
   const x = point.x * cosYaw - point.z * sinYaw;
   const z = point.x * sinYaw + point.z * cosYaw;
   const depth = z * cosPitch + point.y * sinPitch;
   const scale = distance / (distance - depth);
   return {x: x * scale, y: (z * sinPitch - point.y * cosPitch) * scale, depth};
  };
 }
 function cameraExtent(project) {
  return bounds.reduce(({x, y}, point) => {
   const p = project(point);
   return {x: Math.max(x, Math.abs(p.x)), y: Math.max(y, Math.abs(p.y))};
  }, {x: 1, y: 1});
 }
 function loadTree() {
  const allPeople = tree.value === '';
  const members = allPeople ? data.people : components.get(Number(tree.value));
  const placed = members.filter(p => p.component_generation > 0 && !isIsolated(p));
  scene = circular ? layoutCircularTree(placed, data.families, parentIndex) : layoutGenerationLayers(placed, data.families);
  markerLayout = null;
  selectedFamily = null;
  bounds = circular ? [] : scene.layers.flatMap(corners);
  radius = bounds.reduce((max, p) => Math.max(max, Math.hypot(p.x, p.y, p.z)), 1);
  fit = cameraExtent(projector(defaultYaw, defaultPitch));
  generationInputs.clear();
  generationList.replaceChildren();
  for (const {generation} of scene.layers) {
   const label = document.createElement('label');
   const input = document.createElement('input');
   input.type = 'checkbox';
   input.addEventListener('change', () => setGenerationVisible(generation, input.checked));
   label.append(input, `Generation ${generation}`);
   generationList.append(label);
   generationInputs.set(generation, input);
  }
  generationsButton.hidden = circular || !scene.layers.length;
  canvas.hidden = !placed.length;
  viewportControls.hidden = !circular || canvas.hidden;
  issuesButton.hidden = circular || !allPeople || !isolated.length;
  document.getElementById('layers-unplaced').hidden = !allPeople || !unplaced.length;
  const surnames = rankedSurnames(placed);
  legend.replaceChildren(...surnames.slice(0, 6).map(group =>
   surnameKey(group, group === 'Unknown' ? 'Unknown surname' : group)));
  if (surnames.length > 6) legend.append(`+${surnames.length - 6} more surnames`);
  if (circular) {
   legend.replaceChildren();
   const key = document.createElement('details');
   const title = document.createElement('summary');
   title.textContent = 'Lineage colors';
   title.title = 'Expand the legend to dim or restore individual lineages';
   key.append(title);
   for (const id of new Set(placed.flatMap(p => origins.get(p.id) || []))) {
    const label = lineageLabels.get(id).map(personId => name(byId.get(personId))).join(' & ');
    const item = surnameKey('', label);
    item.firstChild.style.backgroundColor = lineageColors.get(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lineage-toggle';
    button.append(item);
    const updateToggle = () => {
     const active = !mutedLineages.has(id);
     button.setAttribute('aria-pressed', String(active));
     button.title = `${active ? 'Dim' : 'Restore'} the ${label} lineage`;
    };
    updateToggle();
    button.addEventListener('click', () => {
     if (!mutedLineages.delete(id)) mutedLineages.add(id);
     updateToggle();
     requestDraw();
    });
    key.append(button);
   }
   if (placed.length) legend.append(key);
  }
  searchablePeople = [...members].sort((a, b) => name(a).localeCompare(name(b)) || a.id - b.id);
  person.replaceChildren(new Option('Select a person', ''));
  for (const p of searchablePeople) {
   person.add(new Option(`${name(p)} · ${generationLabel(p, 'Gen')}`, p.id));
  }
  person.disabled = !members.length;
  search.disabled = !members.length;
  search.value = '';
  refreshSearchMatches();
  history.length = 0;
  selectPerson(null, {remember: false});
  resetView();
 }
 const isLineageMuted = id => {
  const roots = origins.get(id);
  return roots?.length && roots.every(root => mutedLineages.has(root));
 };
 const isPersonVisible = id => !hiddenGenerations.has(byId.get(id)?.component_generation);
 function updateVisibility() {
  for (const [generation, input] of generationInputs) input.checked = !hiddenGenerations.has(generation);
  const hidden = hiddenGenerations.size;
  const count = [...scene.positions.keys()].filter(isPersonVisible).length;
  for (const option of downloadOptions) option.disabled = !count;
  const generations = scene.layers.length - hidden;
  summary.textContent = `${count} people plotted`;
  if (scene.layers.length) summary.append(` · ${generations} ${generations === 1 ? 'generation' : 'generations'}`);
  if (hidden) summary.append(` · ${hidden} hidden`);
  if (!tree.value && trees.length > 1) summary.append(' · Generations are numbered within each connected tree');
  if (!tree.value && unplaced.length) summary.append(` · ${unplaced.length} with no established generation`);
  requestDraw();
 }
 function setGenerationVisible(generation, visible) {
  if (visible) hiddenGenerations.delete(generation);
  else hiddenGenerations.add(generation);
  hovered = hoveredFamily = null;
  canvas.classList.remove('layer-label-hover');
  updateVisibility();
 }
 function revealPersonGeneration(id) {
  if (!scene.positions.has(id)) return;
  const generation = byId.get(id).component_generation;
  if (hiddenGenerations.has(generation)) setGenerationVisible(generation, true);
 }
 function resetView() {
  yaw = defaultYaw;
  pitch = defaultPitch;
  zoom = 1;
  panX = panY = 0;
  hovered = hoveredFamily = null;
  hiddenGenerations.clear();
  canvas.classList.remove('layer-label-hover');
  updateVisibility();
  updateZoom();
 }
 function updateZoom() {
  zoomOut.disabled = !scene.layers.length || zoom <= minZoom;
  zoomIn.disabled = !scene.layers.length || zoom >= maxZoom;
  reset.disabled = !scene.layers.length;
  requestDraw();
 }
 function scaleZoom(factor) {
  zoom = Math.max(minZoom, Math.min(maxZoom, zoom * factor));
  updateZoom();
 }
 function recordedRelatives(id) {
  const groups = {Parents: new Set(), Partners: new Set(), Children: new Set(), Siblings: new Set()};
  for (const family of data.families) {
   if (family.children.includes(id)) {
    family.parents.forEach(parent => groups.Parents.add(parent));
    family.children.forEach(child => groups.Siblings.add(child));
   }
   if (family.parents.includes(id)) {
    family.parents.forEach(parent => groups.Partners.add(parent));
    family.children.forEach(child => groups.Children.add(child));
   }
  }
  for (const family of data.families) {
   if (family.parents.some(parent => groups.Parents.has(parent))) {
    family.children.forEach(child => groups.Siblings.add(child));
   }
  }
  for (const ids of Object.values(groups)) ids.delete(id);
  return groups;
 }
 function previewAncestor(id) {
  branchTip = id;
  for (const label of relatives.querySelectorAll('.ancestor-color')) {
   label.classList.toggle('ancestor-associated', id !== null && Number(label.dataset.person) === id);
  }
  branch = id === null ? null : traceGenerations(id, ancestry.reverse).distance;
  requestDraw();
 }
 function renderAncestors(id) {
  ancestry = traceGenerations(id, parentIndex);
  marked = new Set(ancestry.distance.keys());
  if (marked.size === 1) {
   relatives.textContent = 'No parents recorded';
   return;
  }
  const instructions = document.createElement('p');
  instructions.textContent = 'Hover, focus, or select an ancestor to highlight their name and their parents’ matching labels.';
  relatives.append(instructions);
  function coloredName(personId, prefix = '') {
   const label = document.createElement('span');
   label.className = 'ancestor-color';
   label.dataset.person = personId;
   label.textContent = prefix + name(byId.get(personId));
   return label;
  }
  let previousDepth = 0;
  for (const [ancestor, depth] of ancestry.distance) {
   if (!depth) continue;
   if (depth !== previousDepth) {
    const heading = document.createElement('h4');
    heading.textContent = ['','Parents','Grandparents','Great-grandparents'][depth] || `Ancestors · ${depth} generations back`;
    relatives.append(heading);
    previousDepth = depth;
   }
   const button = document.createElement('button');
   button.type = 'button';
   button.className = 'ancestor-entry';
   button.title = `Pin or unpin the connection to ${name(byId.get(ancestor))}`;
   button.setAttribute('aria-pressed', 'false');
   button.append(coloredName(ancestor));
   const info = document.createElement('small');
   for (const child of ancestry.reverse.get(ancestor)) {
    info.append(coloredName(child, 'Parent of '));
   }
   if (!parentIndex.get(ancestor)?.size) {
    const endpoint = document.createElement('span');
    endpoint.className = 'ancestor-endpoint';
    endpoint.textContent = 'No parents recorded';
    info.append(endpoint);
   }
   button.append(info);
   button.addEventListener('pointerenter', () => previewAncestor(ancestor));
   button.addEventListener('pointerleave', () => previewAncestor(pinned));
   button.addEventListener('focus', () => previewAncestor(ancestor));
   button.addEventListener('blur', () => previewAncestor(pinned));
   button.addEventListener('click', () => {
    relatives.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    pinned = pinned === ancestor ? null : ancestor;
    button.setAttribute('aria-pressed', String(pinned !== null));
    if (pinned !== null) revealPersonGeneration(pinned);
    previewAncestor(pinned);
   });
   relatives.append(button);
  }
 }
 function publishPersonSelection(id, {replace = false} = {}) {
  if (id === null) {
   onPick?.(null, '');
  } else if (ancestry) {
   onPick?.(new Set(ancestry.distance.keys()), `${name(byId.get(id))} and recorded ancestors`, {mode:'replace'});
  } else {
   onPick?.(new Set([id]), name(byId.get(id)), replace ? {mode:'replace'} : undefined);
  }
 }
 ancestorToggle.addEventListener('change', () => {
  selectPerson(selected, {remember: false, reveal: false});
  publishPersonSelection(selected, {replace:true});
 });
 function selectPerson(id, {remember = true, reveal = true} = {}) {
  if (remember && selected !== null && selected !== id) history.push(selected);
  back.disabled = !history.length;
  marked = new Set();
  ancestry = branch = pinned = branchTip = null;
  if (id === null) ancestorToggle.checked = false;
  ancestorToggle.parentElement.hidden = id === null;
  relatives.classList.toggle('ancestor-list', ancestorToggle.checked);
  relatives.replaceChildren();
  relatives.scrollTop = 0;
  selected = id;
  person.value = id ?? '';
  const p = byId.get(id);
  if (reveal) revealPersonGeneration(id);
  detail.replaceChildren();
  for (const [personId, button] of unplacedButtons) {
   button.setAttribute('aria-pressed', String(personId === id));
  }
  if (p) {
   const rank = generationLabel(p, 'Generation');
   const entry = surnameKey(p.group, name(p));
   if (circular) {
    const roots = founders.has(id) ? [founders.get(id)] : origins.get(id);
    const colors = roots?.length ? roots.map(root => lineageColors.get(root)) : ['#697574'];
    const lightened = colors.map(color => `color-mix(in srgb, ${color} 16%, white)`);
    entry.firstChild.style.background = colors.length > 1 ? 'conic-gradient(' + colors.map((color,i) =>
     color+' '+(100*i/colors.length)+'% '+(100*(i+1)/colors.length)+'%').join(',') + ')' : colors[0];
    entry.style.background = lightened.length > 1 ? `linear-gradient(90deg, ${lightened.join(', ')})` : lightened[0];
   }
   entry.classList.add('family-side-person');
   const metadata = document.createElement('small');
   const dates = [p.birth === null ? '' : `Born ${p.birth}`, p.death === null ? '' : `Died ${p.death}`].filter(Boolean);
   metadata.textContent = [rank, ...dates, ...(circular && founders.has(id) ? ['Lineage founder'] : [])].join(' · ');
   entry.append(metadata, familySearchAction(p));
   detail.append(entry);
   if (ancestorToggle.checked) {
    renderAncestors(id);
    requestDraw();
    return;
   }
   const groups = recordedRelatives(id);
   marked = new Set([id, ...groups.Parents, ...groups.Partners, ...groups.Children]);
   for (const [role, ids] of Object.entries(groups)) {
    const heading = document.createElement('h4');
    heading.textContent = role;
    relatives.append(heading);
    const members = [...ids].map(key => byId.get(key)).filter(Boolean)
     .sort((a, b) => name(a).localeCompare(name(b)) || a.id - b.id);
    if (!members.length) relatives.append('None recorded');
    for (const member of members) {
     const button = document.createElement('button');
     button.type = 'button';
     button.className = 'family-relative';
     button.textContent = name(member);
     button.title = `Show family details for ${name(member)}`;
     button.addEventListener('click', () => {
      selectPerson(member.id);
      detail.focus({preventScroll: true});
     });
     relatives.append(button);
    }
   }
  } else {
   detail.textContent = 'Select a person to see their recorded family.';
  }
  requestDraw();
 }
 function path(ctx, points, close = false) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  if (close) ctx.closePath();
 }
 function drawLayerPlanes(width,height,dotRadius,generationLabels) {
  const project = projector(yaw, pitch);
  const baseScale = Math.min(Math.max(1, width - 50) / (2 * fit.x),
   Math.max(1, height - 54) / (2 * fit.y), 2);
  const scale = zoom * baseScale;
  if (!markerLayout || markerLayout.width !== width || markerLayout.height !== height) {
   const initial = projector(defaultYaw, defaultPitch);
   const projected = [...scene.positions.values()].map(point => {
    const p = initial(point);
    return {id: point.id, x: width / 2 + p.x * baseScale, y: height / 2 + p.y * baseScale, depth: p.depth};
   });
   // Resolve collisions once in the home view. Invert its camera transform
   // at each person's depth so the marker then rotates rigidly with the tree.
   const markers = separateProjectedNodes(projected, width, height, dotRadius * 2 + 4).map(p => {
    const anchor = scene.positions.get(p.id);
    const units = (1 - p.depth / (5 * radius)) / baseScale;
    const dx = (p.x - p.anchorX) * units, dy = (p.y - p.anchorY) * units;
    const dz = dy * Math.sin(defaultPitch);
    return {id: p.id, x: anchor.x + dx * Math.cos(defaultYaw) + dz * Math.sin(defaultYaw),
     y: anchor.y - dy * Math.cos(defaultPitch),
     z: anchor.z - dx * Math.sin(defaultYaw) + dz * Math.cos(defaultYaw)};
   });
   markerLayout = {width, height, markers};
  }
  const screen = point => {
   const p = project(point);
   return {x: width / 2 + p.x * scale, y: height / 2 + p.y * scale, depth: p.depth};
  }
  for (const layer of scene.layers) {
   const polygon = corners(layer).map(screen);
   if (!hiddenGenerations.has(layer.generation)) {
    path(ctx, polygon, true);
    ctx.fillStyle = layer.generation % 2 ? '#d9e7dcaa' : '#dce7eeaa';
    ctx.strokeStyle = '#a7bdb4';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
   }
   const anchor = polygon.reduce((left, point) => point.x < left.x ? point : left);
   const label = `Gen ${layer.generation}`;
   const span = ctx.measureText(label).width;
   generationLabels.push({generation: layer.generation, label, span,
    x: Math.max(8, anchor.x - span - 6), y: anchor.y});
  }
  return screen;
 }
 function draw() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(width * density), pixelsHigh = Math.round(height * density);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
   canvas.width = pixelsWide;
   canvas.height = pixelsHigh;
  }
  ctx.setTransform(density, 0, 0, density, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ({displayed, displayedFamilies, generationLabels} = drawScene(ctx, width, height));
 }
 function drawScene(ctx, width, height, fitChart = false) {
  const displayedFamilies = [], generationLabels = [];
  if (!scene.layers.length) return {displayed:[], displayedFamilies, generationLabels};

  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  let screen;
  const dotRadius = Math.min(3.3, Math.sqrt(width * height / (scene.positions.size * 35)));
  if (circular) {
   const outerRing = scene.layers.at(-1).radius;
   const chartRadius = fitChart ? scene.markers.reduce((radius, marker) =>
    Math.max(radius, Math.hypot(marker.x, marker.y)), outerRing) : outerRing;
   const scale = (fitChart ? 1 : zoom) * Math.max(1, Math.min(width,height)-48) / (2*chartRadius);
   const angle = yaw - defaultYaw;
   const centerX = width / 2 + (fitChart ? 0 : panX), centerY = height / 2 + (fitChart ? 0 : panY);
   screen = p => ({x:centerX + scale*(p.x*Math.cos(angle)-p.y*Math.sin(angle)),
    y:centerY + scale*(p.x*Math.sin(angle)+p.y*Math.cos(angle)), depth:0});
   const points = [...scene.positions.values()].filter(p => isPersonVisible(p.id))
    .concat(scene.markers.filter(marker => marker.ids.some(isPersonVisible)))
    .map(point => ({...screen(point), radius:Math.hypot(point.x,point.y)*scale}));
   const rings = scene.layers.map(layer => {
    const radius = layer.radius * scale;
    const label = String(layer.generation);
    const span = ctx.measureText(label).width;
    const neighbors = points.filter(point => Math.abs(point.radius - radius) < span/2 + 24);
    return {layer, radius, label, span, neighbors};
   });
   // Look for one common bearing that crosses the fewest node hit areas.
   let best = Infinity, direction = {x:0,y:-1};
   for (let step = 0; step < 72; step++) {
    const bearing = step * Math.PI / 36;
    const x = Math.sin(bearing), y = -Math.cos(bearing);
    let score = 0;
    for (const ring of rings) {
     for (const point of ring.neighbors) {
      const overlapX = ring.span/2+12 - Math.abs(point.x-centerX-ring.radius*x);
      const overlapY = 17 - Math.abs(point.y-centerY-ring.radius*y);
      if (overlapX > 0 && overlapY > 0) score += overlapX * overlapY;
     }
    }
    if (score < best) {best = score; direction = {x,y};}
    if (score === 0) break;
   }
   ctx.strokeStyle = '#b7c7bb';
   ctx.lineWidth = 1;
   for (const {layer, radius:r, label, span} of rings) {
    generationLabels.push({generation:layer.generation,label,span,
     x:centerX+r*direction.x-span/2, y:centerY+r*direction.y});
    if (hiddenGenerations.has(layer.generation)) continue;
    ctx.beginPath();
    ctx.arc(centerX,centerY,r,0,Math.PI*2);
    ctx.stroke();
   }
  } else {
   screen = drawLayerPlanes(width,height,dotRadius,generationLabels);
  }
  const active = selected ?? (fitChart ? null : hovered);
  const emphasized = branch || marked;
  const activeFamily = fitChart ? selectedFamily : hoveredFamily ?? selectedFamily;
  const familyMembers = new Set(activeFamily?.ids);
  const visibleLinks = scene.links.filter(link => link.ids.every(isPersonVisible));
  const visibleMarkers = new Set(visibleLinks.map(link => link.family));
  const selectedConnections = new Map();
  for (const link of visibleLinks) {
   if (!link.family) continue;
   const id = link.ids[0];
   if (linkedSelection?.has(id) && !isLineageMuted(id)) {
    selectedConnections.set(link.family, (selectedConnections.get(link.family) || 0) + 1);
   }
  }
  const hasFocus = link => {
   if (!link.family) return !ancestry && (link.ids.includes(active) || link.children?.includes(selected));
   if (link.family === activeFamily) return true;
   if (selectedConnections.get(link.family) >= 2 && linkedSelection.has(link.ids[0]) &&
    !isLineageMuted(link.ids[0])) return true;
   if (linkedSelection?.size > 1) return false;
   return ancestry ? link.ids.every(id => emphasized.has(id)) &&
    link.family.ids.filter(id => emphasized.has(id)).length > 1 : link.family.ids.includes(active);
  };
  const links = [...visibleLinks.filter(link => !hasFocus(link)), ...visibleLinks.filter(hasFocus)];
  for (const link of links) {
   const highlighted = hasFocus(link);
   path(ctx, [screen(link.from), screen(link.to)]);
   const muted = circular && link.ids.every(isLineageMuted);
   ctx.strokeStyle = highlighted ? '#a24b29' : muted || selected !== null || (circular && linkedSelection) ? '#657e7326' : '#657e7359';
   ctx.lineWidth = highlighted ? 1.8 : 1;
   ctx.stroke();
  }
  if (circular) for (const marker of scene.markers) {
   if (!visibleMarkers.has(marker)) continue;
   const point = screen(marker);
   displayedFamilies.push({marker, ...point});
   const {x,y} = point;
   ctx.fillStyle = '#f7f8f3';
   ctx.strokeStyle = marker === activeFamily || selectedConnections.get(marker) >= 2 ||
    (!(linkedSelection?.size > 1) && marker.ids.includes(active)) ? '#a24b29' : '#657e73';
   ctx.lineWidth = marker === activeFamily ? 2.5 : 1.3;
   ctx.fillRect(x-3,y-3,6,6);
   ctx.strokeRect(x-3,y-3,6,6);
  }
  if (ancestry && !circular) {
   // Trace just the relevant half of a couple's connector on a single branch.
   for (const link of visibleLinks) {
    if (link.children || !emphasized.has(link.to.id)) continue;
    for (const parent of link.ids.slice(0, -1)) {
     const position = scene.positions.get(parent);
     if (!position || !emphasized.has(parent)) continue;
     path(ctx, [screen(position), screen(link.from), screen(link.to)]);
     ctx.strokeStyle = '#a24b29';
     ctx.lineWidth = 2;
     ctx.stroke();
    }
   }
  }
  const markers = circular ? [...scene.positions.values()] : markerLayout.markers;
  const displayed = markers.filter(marker => isPersonVisible(marker.id)).map(marker => {
   const anchor = screen(scene.positions.get(marker.id));
   return {id: marker.id, ...screen(marker), anchorX: anchor.x, anchorY: anchor.y};
  }).sort((a, b) => a.depth - b.depth);
  for (const p of displayed) {
   if (p.x === p.anchorX && p.y === p.anchorY) continue;
   path(ctx, [{x: p.anchorX, y: p.anchorY}, p]);
   ctx.strokeStyle = emphasized.has(p.id) ? '#a24b29' : selected === null ? '#60756e80' : '#60756e26';
   ctx.lineWidth = 0.8;
   ctx.stroke();
  }
  for (const point of displayed) {
   const highlighted = point.id === active;
   if (circular) {
    const roots = origins.get(point.id);
    const founder = founders.has(point.id);
    const inHoveredFamily = familyMembers.has(point.id);
    const r = dotRadius + (founder ? 2 : 0.7) + (inHoveredFamily ? 1.5 : 0);
    ctx.save();
    ctx.translate(point.x,point.y);
    const outsideFocus = linkedSelection ? !linkedSelection.has(point.id) :
     selected !== null && !emphasized.has(point.id);
    ctx.globalAlpha = !inHoveredFamily && (isLineageMuted(point.id) || (outsideFocus && !highlighted)) ? 0.35 : 1;
    if (founder) {
     ctx.rotate(Math.PI/4);
     ctx.fillStyle = lineageColors.get(founders.get(point.id));
     ctx.fillRect(-r,-r,2*r,2*r);
    } else if (roots.length) {
     roots.forEach((root,i) => {
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.arc(0,0,r,Math.PI*2*i/roots.length,Math.PI*2*(i+1)/roots.length);
      ctx.fillStyle = lineageColors.get(root);
      ctx.fill();
     });
    } else {
     ctx.beginPath();
     ctx.arc(0,0,r,0,2*Math.PI);
     ctx.fillStyle = '#697574';
     ctx.fill();
    }
    ctx.strokeStyle = inHoveredFamily ? '#a24b29' :
     highlighted || linkedSelection?.has(point.id) ? '#162e28' : founder ? '#354b42' : '#fff';
    ctx.lineWidth = highlighted || inHoveredFamily ? 2.5 : 1;
    if (founder) ctx.strokeRect(-r,-r,2*r,2*r);
    else {ctx.beginPath(); ctx.arc(0,0,r,0,2*Math.PI); ctx.stroke();}
    ctx.restore();
    continue;
   }
   const matches = linkedSelection?.has(point.id);
   ctx.beginPath();
   ctx.arc(point.x, point.y, highlighted ? dotRadius + 1.5 : dotRadius, 0, Math.PI * 2);
   const color = surnameColor(byId.get(point.id).group);
   ctx.fillStyle = linkedSelection ? (matches ? '#176b62' : color + '38')
    : selected === null || emphasized.has(point.id) ? color : color + '55';
   ctx.fill();
   ctx.strokeStyle = highlighted ? '#24353a' : emphasized.has(point.id) ? '#a24b29' : '#fff';
   ctx.lineWidth = highlighted ? 2 : 1;
   ctx.stroke();
  }
  const labels = circular ? generationLabels.map(({x,y,span}) => ({x:x-4,y,end:x+span+4})) : [];
  const founderIds = circular ? [...founders.keys()] : [];
  const relatedIds = ancestry ? branch || parentIndex.get(selected) || [] : marked;
  const labelIds = [selected, branchTip, fitChart ? null : hovered, ...founderIds, ...relatedIds];
  const labelWidth = width;
  const labelPoints = [...new Set(labelIds)].map(id => displayed.find(p => p.id === id)).filter(Boolean)
   .map(point => ({point, text:name(byId.get(point.id))}));
  const familyPoint = displayedFamilies.find(point => point.marker === activeFamily);
  if (familyPoint) {
   labelPoints.unshift({point:familyPoint, text:familyLabel(activeFamily)});
  }
  for (const {point,text} of labelPoints) {
   if (point.x < 0 || point.x > labelWidth || point.y < 0 || point.y > height || labelWidth <= 16) continue;
   const span = Math.min(ctx.measureText(text).width, labelWidth - 16);
   const x = Math.max(8, Math.min(point.x + 9, labelWidth - span - 8));
   let y;
   for (let row = 0; row < height / 16; row++) {
    const candidate = point.y + (row % 2 ? 1 : -1) * (12 + 16 * Math.floor(row / 2));
    if (candidate < 9 || candidate > height - 9) continue;
    if (labels.some(box => Math.abs(box.y - candidate) < 16 && x < box.end + 4 && x + span + 4 > box.x)) continue;
    y = candidate;
    break;
   }
   if (y === undefined) continue;
   labels.push({x, end: x + span, y});
   path(ctx, [point, {x: Math.max(x, Math.min(point.x, x + span)), y}]);
   ctx.strokeStyle = '#78665a';
   ctx.lineWidth = 1;
   ctx.stroke();
   ctx.strokeStyle = '#fff';
   ctx.lineWidth = 4;
   ctx.fillStyle = '#24353a';
   ctx.strokeText(text, x, y, span);
   ctx.fillText(text, x, y, span);
  }
  // Draw labels above people so their hit regions match the visible targets.
  for (const {generation, label, x, y, span} of generationLabels) {
   const hidden = hiddenGenerations.has(generation);
   ctx.fillStyle = hidden ? '#e8ebe5' : '#f7f4ed';
   ctx.fillRect(x - 4, y - 9, span + 8, 18);
   ctx.fillStyle = hidden ? '#526366' : '#314e48';
   ctx.fillText(label, x, y);
  }
  if (brush) {
   ctx.fillStyle = '#176b6220';
   ctx.strokeStyle = '#176b62';
   ctx.lineWidth = 1;
   ctx.fillRect(brush.x, brush.y, brush.width, brush.height);
   ctx.strokeRect(brush.x, brush.y, brush.width, brush.height);
  }
  return {displayed, displayedFamilies, generationLabels};
 }
 function hitTarget(event) {
  const bounds = canvas.getBoundingClientRect();
  const x = event.clientX - bounds.left - canvas.clientLeft;
  const y = event.clientY - bounds.top - canvas.clientTop;
  const label = generationLabels.findLast(box =>
   x >= box.x - 4 && x <= box.x + box.span + 4 && Math.abs(box.y - y) <= 9);
  if (label) return {generation: label.generation};
  let nearest = null, distance = 10;
  for (const point of displayed) {
   if (!isPersonVisible(point.id)) continue;
   const separation = Math.hypot(point.x - x, point.y - y);
   if (separation <= distance) {
    distance = separation;
    nearest = point.id;
   }
  }
  let family = null;
  for (const point of displayedFamilies) {
   const separation = Math.hypot(point.x - x, point.y - y);
   if (separation <= Math.min(distance, 8)) {
    distance = separation;
    family = point.marker;
   }
  }
  return family ? {family} : {personId: nearest};
 }
 function familyLabel(marker) {
  const parents = marker.parents.map(id => name(byId.get(id))).join(' & ');
  return parents ? `Family · ${parents}` : `Family ${marker.id}`;
 }
 function rotate(horizontal, vertical) {
  yaw += horizontal;
  pitch = Math.max(0.08, Math.min(1.17, pitch + vertical));
  requestDraw();
 }
 canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag) return;
  drag = {
   id:event.pointerId, x:event.clientX, y:event.clientY, moved:false,
   selecting:!circular && event.shiftKey,
   panning:circular && !(event.ctrlKey || event.shiftKey || event.altKey),
  };
  hoveredFamily = null;
  requestDraw();
  canvas.setPointerCapture(event.pointerId);
 });
 canvas.addEventListener('contextmenu', event => {
  if (circular && event.ctrlKey) event.preventDefault();
 });
 canvas.addEventListener('pointermove', event => {
  if (drag?.id === event.pointerId) {
   const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
   if (!drag.moved && Math.hypot(dx, dy) < 4) return;
   if (drag.selecting) {
    const bounds = canvas.getBoundingClientRect();
    brush = {x:Math.min(drag.x,event.clientX)-bounds.left-canvas.clientLeft,
     y:Math.min(drag.y,event.clientY)-bounds.top-canvas.clientTop, width:Math.abs(dx), height:Math.abs(dy)};
    drag.moved = true;
    requestDraw();
    return;
   }
   drag = {...drag, x:event.clientX, y:event.clientY, moved:true};
   hovered = hoveredFamily = null;
   canvas.classList.remove('layer-label-hover');
   if (drag.panning) {
    panX += dx;
    panY += dy;
    requestDraw();
   } else {
    rotate(dx * 0.009, dy * 0.007);
   }
  } else {
   const target = hitTarget(event);
   canvas.classList.toggle('layer-label-hover', target.generation !== undefined || Boolean(target.family));
   canvas.title = target.family ? 'Click to select the recorded parents and children' : target.generation === undefined ? '' :
    `Click to ${hiddenGenerations.has(target.generation) ? 'show' : 'hide'} generation ${target.generation}`;
   const id = target.personId ?? null;
   const family = target.family ?? null;
   if (id === hovered && family === hoveredFamily) return;
   hovered = id;
   hoveredFamily = family;
   requestDraw();
  }
 });
 canvas.addEventListener('pointerup', event => {
  if (drag?.id !== event.pointerId) return;
  if (brush) {
   const {x,y,width,height} = brush;
   const right = Math.min(x+width,canvas.clientWidth);
   const ids = displayed.filter(p => p.x >= x && p.x < right && p.y >= y && p.y <= y+height).map(p=>p.id);
   brush = null;
   if (ids.length) onPick?.(new Set(ids), circular ? 'Circular tree' : 'Generation layers');
   requestDraw();
  } else if (!drag.moved) {
   const target = hitTarget(event);
   if (target.generation !== undefined) {
    setGenerationVisible(target.generation, hiddenGenerations.has(target.generation));
   } else if (target.family) {
    selectedFamily = target.family;
    history.length = 0;
    selectPerson(null, {remember:false});
    onPick?.(new Set(selectedFamily.ids), familyLabel(selectedFamily));
   } else {
    const id = target.personId;
    const repeatSelection = id === selected && linkedSelection?.size === 1 && linkedSelection.has(id);
    if (circular && (id === null || repeatSelection)) {
     onPick?.(null, '');
    } else {
     selectPerson(id);
     if (id !== null) publishPersonSelection(id);
    }
   }
  }
  drag = null;
 });
 canvas.addEventListener('lostpointercapture', () => { drag = null; brush = null; requestDraw(); });
 canvas.addEventListener('pointerleave', () => {
  canvas.title = '';
  hovered = hoveredFamily = null;
  canvas.classList.remove('layer-label-hover');
  requestDraw();
 });
 canvas.addEventListener('wheel', event => {
  const mode = event.deltaMode;
  if (!scene.layers.length || !event.deltaY || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const pixelsPerUnit = mode === WheelEvent.DOM_DELTA_LINE ? 16
   : mode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
  scaleZoom(Math.exp(-event.deltaY * pixelsPerUnit * 0.002));
 }, {passive:false});
 canvas.addEventListener('keydown', event => {
  const change = {ArrowLeft:[-0.12,0], ArrowRight:[0.12,0], ArrowUp:[0,-0.08], ArrowDown:[0,0.08]}[event.key];
  if (event.key === 'Home') resetView();
  else if (change) rotate(...change);
  else return;
  event.preventDefault();
 });
 tree.addEventListener('change', loadTree);
 back.addEventListener('click', () => {
  if (!history.length) return;
  selectPerson(history.pop(), {remember: false});
  if (ancestry) publishPersonSelection(selected);
  if (back.disabled) detail.focus({preventScroll: true});
 });
 person.addEventListener('change', () => {
  const id = person.value ? Number(person.value) : null;
  selectPerson(id);
  publishPersonSelection(id);
 });
 function refreshSearchMatches() {
  const query = normalize(search.value.trim());
  searchIndex = -1;
  searchMatches = query ? searchablePeople.filter(p =>
   String(p.id) === query || normalize(name(p)).includes(query) ||
   p.reference?.toLowerCase().split('; ').some(reference => reference === query || reference.endsWith(' ' + query))) : [];
  searchStatus.textContent = !query ? '' : !searchMatches.length ? 'No matches' :
   `${searchMatches.length} ${searchMatches.length === 1 ? 'match' : 'matches'} · Press Return to cycle`;
 }
 search.addEventListener('input', refreshSearchMatches);
 search.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || !searchMatches.length) return;
  event.preventDefault();
  const count = searchMatches.length;
  searchIndex = searchIndex === -1 ? (event.shiftKey ? count - 1 : 0) :
   (searchIndex + (event.shiftKey ? -1 : 1) + count) % count;
  const {id} = searchMatches[searchIndex];
  selectPerson(id);
  publishPersonSelection(id);
  searchStatus.textContent = `${searchIndex + 1} of ${count} matches · Return for next`;
 });
 for (const button of downloadOptions) {
  button.addEventListener('click', () => {
   const format = button.dataset.format;
   downloadMenu.open = false;
   downloadMenu.querySelector('summary').focus();
   if (format === 'image') {
    const size = 900, image = document.createElement('canvas');
    image.width = image.height = 2 * size;
    const imageContext = image.getContext('2d');
    imageContext.scale(2, 2);
    imageContext.fillStyle = getComputedStyle(canvas).backgroundColor;
    imageContext.fillRect(0, 0, size, size);
    drawScene(imageContext, size, size, true);
    image.toBlob(blob => {
     if (blob) downloadProfileExport(blob, 'png', 'image/png', 'circular-tree');
    });
    return;
   }
   const people = searchablePeople.filter(p => scene.positions.has(p.id) && isPersonVisible(p.id));
   const content = format === 'gedcom' ? profileGedcom(people, data) : profileTreeText(people, data);
   downloadProfileExport(content, format === 'gedcom' ? 'ged' : 'txt', 'text/plain;charset=utf-8', 'circular-tree');
  });
 }
 document.addEventListener('click', event => {
  if (downloadMenu.open && !downloadMenu.contains(event.target)) downloadMenu.open = false;
 });
 downloadMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !downloadMenu.open) return;
  event.stopPropagation();
  downloadMenu.open = false;
  downloadMenu.querySelector('summary').focus();
 });
 zoomOut.addEventListener('click', () => scaleZoom(1 / 1.2));
 zoomIn.addEventListener('click', () => scaleZoom(1.2));
 reset.addEventListener('click', resetView);
 home.addEventListener('click', resetView);
 new ResizeObserver(requestDraw).observe(canvas);
 loadTree();
 return {
  updateSelection(ids) {
   linkedSelection = ids;
   if (selectedFamily && (ids?.size !== selectedFamily.ids.length ||
    !selectedFamily.ids.every(id => ids.has(id)))) selectedFamily = null;
   if (circular && ids === null) {
    history.length = 0;
    hovered = hoveredFamily = null;
    selectPerson(null, {remember:false});
   }
   requestDraw();
  },
  setCircular(value) {
   if (value === circular) {requestDraw(); return;}
   circular = value;
   person.parentElement.hidden = circular;
   search.parentElement.hidden = !circular;
   downloadMenu.hidden = !circular;
   downloadMenu.open = false;
   toolbarActions.hidden = circular;
   if (circular) viewportControls.append(zoomOut, zoomIn);
   else reset.before(zoomOut, zoomIn);
   const title = circular ? 'Circular tree' : 'Generation layers';
   document.getElementById('layers-title').textContent = title;
   canvas.setAttribute('aria-label', title);
   legend.setAttribute('aria-label', circular ? 'Lineage colors' : 'Most common surnames');
   instructions.textContent = circular ? `Drag to pan. Hold Control, Shift, or Option (Alt) while dragging to rotate. Read generations from the center outward. Labeled diamonds mark lineage founders. Colors follow ${data.segments.length ? 'the lineages on Family Profile' : 'recorded founding families'}. Divided circles share multiple lineages. Gray circles have no assigned lineage. Use Lineage colors to dim or restore branches. Hover over a family square to preview its parents and children. Click the square to select them. Click a person for details. Click them again or click empty space to clear the selection. Click a number on a ring to hide or restore that generation.` : layerInstructions;
   const current = selected;
   loadTree();
   if (current !== null) selectPerson(current,{remember:false});
  }
 };
}
