function lineageParentIndex(families, peopleById) {
 const parents = new Map();
 for (const family of families) {
  for (const child of family.children) {
   if (!parents.has(child)) parents.set(child, new Set());
   for (const parent of family.parents) {
    if (parent !== child && peopleById.has(parent)) parents.get(child).add(parent);
   }
  }
 }
 return parents;
}

// The registry chart defines the named lineages. Without named segments,
// give each recorded founding family one color, shared by its founders.
function circularLineages(people, segments, families, parents) {
 const origins = new Map(), founders = new Map(), labels = new Map();
 const rootFamilies = new Map();
 if (!segments.length) {
  for (const {id, parents: pair, children} of families) {
   if (!children.length || !pair.length || pair.some(parent => parents.get(parent)?.size)) continue;
   const key = -id;
   labels.set(key, pair);
   for (const parent of pair) {
    if (!rootFamilies.has(parent)) rootFamilies.set(parent, []);
    rootFamilies.get(parent).push(key);
   }
  }
 }
 const ordered = [...people].sort((a,b) => a.component_generation - b.component_generation || a.id - b.id);
 for (const p of ordered) {
  if (!p.component_generation) continue;
  const segment = segments[p.segment];
  const roots = rootFamilies.get(p.id);
  const inherited = new Set(roots);
  if (segment) {
   inherited.add(segment.start);
   labels.set(segment.start, [segment.start]);
  } else for (const parent of parents.get(p.id) || []) {
   for (const id of origins.get(parent) || []) inherited.add(id);
  }
  origins.set(p.id, [...inherited]);
  const founding = segment?.start === p.id ? [p.id] : roots;
  if (founding) founders.set(p.id, founding[0]);
 }
 const palette = [
  '#0069a6', '#c64a14', '#7350a2', '#32834c', '#ba2d50',
  '#b17a00', '#007b81', '#785036', '#af438e', '#414b80',
 ];
 const colors = new Map();
 let index = 0;
 for (const id of labels.keys()) {
  colors.set(id, palette[index] ?? `hsl(${(index * 137.508) % 360} 58% ${index % 2 ? 31 : 52}%)`);
  index++;
 }
 return {origins, founders, colors, labels};
}

function layoutCircularTree(people, families, parents) {
 const turn = 2 * Math.PI;
 const tiers = new Map(), positions = new Map(), layers = [];
 const partners = new Map();
 for (const {parents: pair} of families) {
  if (pair.length !== 2) continue;
  for (const [id, mate] of [pair, [pair[1], pair[0]]]) {
   if (!partners.has(id)) partners.set(id, []);
   partners.get(id).push(mate);
  }
 }
 for (const p of people) {
  if (!tiers.has(p.component_generation)) tiers.set(p.component_generation, []);
  tiers.get(p.component_generation).push(p.id);
 }
 let previousRadius = 0;
 for (const [generation, ids] of [...tiers].sort(([a],[b]) => a-b)) {
  const radius = Math.max(previousRadius + 48, ids.length * 13 / turn);
  previousRadius = radius;

  const target = new Map();
  for (const id of ids) {
   const anchors = [...(parents.get(id) || [])].map(p => positions.get(p)).filter(Boolean);
   if (!anchors.length) continue;
   const x = anchors.reduce((sum,p) => sum + Math.cos(p.angle),0);
   const y = anchors.reduce((sum,p) => sum + Math.sin(p.angle),0);
   target.set(id, Math.hypot(x,y) < 1e-8 ? anchors[0].angle : Math.atan2(y,x));
  }
  // Partners entering a recorded branch share its sector. Unanchored couples
  // on the innermost ring start next to each other.
  const rootOrder = new Set();
  for (const id of ids) {
   rootOrder.add(id);
   for (const mate of partners.get(id) || []) rootOrder.add(mate);
  }
  const index = new Map([...rootOrder].map((id,i) => [id,i]));
  const sorted = ids.map(id => {
   const spouse = (partners.get(id) || []).find(mate => target.has(mate));
   const angle = target.get(id) ?? target.get(spouse) ?? turn * index.get(id) / index.size;
   return {id, angle:(angle + turn) % turn};
  }).sort((a,b) => a.angle-b.angle || a.id-b.id);
  // Cut inside the largest empty arc. Space crowded siblings symmetrically
  // around their parent bearing while preserving order across the zero seam.
  let cut = 0, largest = -1;
  sorted.forEach((p,i) => {
   const next = (i+1) % sorted.length;
   const gap = sorted[next].angle - p.angle + (next === 0 ? turn : 0);
   if (gap > largest) {largest = gap; cut = next;}
  });
  const ring = sorted.slice(cut).concat(sorted.slice(0,cut));
  const start = ring[0].angle - largest/2;
  const spacing = Math.min(13/radius, turn/ring.length);
  const blocks = [];
  ring.forEach((p,i) => {
   const desired = p.angle + (p.angle < ring[0].angle ? turn : 0);
   let sum = desired - i*spacing, count = 1;
   while (blocks.length && blocks.at(-1).mean > sum/count) {
    const last = blocks.pop();
    sum += last.mean * last.count;
    count += last.count;
   }
   blocks.push({mean:sum/count, count});
  });
  layers.push({generation, radius});
  let i = 0;
  for (const block of blocks) {
   const base = Math.max(start + spacing/2, Math.min(block.mean, start + turn - (ring.length-0.5)*spacing));
   for (let j=0; j<block.count; j++,i++) {
    const angle = base + i*spacing;
    const id = ring[i].id;
    positions.set(id,{id, angle, x:radius*Math.sin(angle), y:-radius*Math.cos(angle), z:0});
   }
  }
 }
 const links = [], markers = [];
 for (const family of families) {
  const parents = family.parents.map(id => positions.get(id)).filter(Boolean);
  const children = family.children.map(id => positions.get(id)).filter(Boolean);
  if (!parents.length && children.length < 2) continue;
  const anchors = parents.length ? parents : children;
  const radius = Math.hypot(anchors[0].x, anchors[0].y);
  const x = anchors.reduce((sum,p) => sum + p.x, 0);
  const y = anchors.reduce((sum,p) => sum + p.y, 0);
  const angle = Math.hypot(x,y) < 1e-8 ? anchors[0].angle : Math.atan2(x,-y);
  const distance = radius + (parents.length ? 21 : -21);
  const marker = {id:family.id, parents:family.parents, x:distance*Math.sin(angle), y:-distance*Math.cos(angle),
   ids:[...new Set([...family.parents, ...family.children])]};
  // Families can share parents. Offset coincident squares along the same ring.
  let offset = 0;
  while (markers.some(other => Math.hypot(other.x-marker.x, other.y-marker.y) < 12)) {
   offset += 1;
   const bearing = angle + (offset % 2 ? 1 : -1) * Math.ceil(offset/2) * 13 / distance;
   marker.x = distance*Math.sin(bearing);
   marker.y = -distance*Math.cos(bearing);
   if (offset*13 > 2*Math.PI*distance) break;
  }
  markers.push(marker);
  for (const point of parents) {
   links.push({from:point, to:marker, ids:[point.id], family:marker});
  }
  for (const point of children) {
   links.push({from:marker, to:point, ids:[point.id], family:marker});
  }
 }
 return {positions, layers, links, markers};
}
