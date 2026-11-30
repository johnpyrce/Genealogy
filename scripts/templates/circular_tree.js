// Use the recorded registry segments first. Elsewhere, retain every recorded
// founder reachable through a parent, including both sides of a union.
function circularLineages(people, segments, parents) {
 const origins = new Map(), founders = new Map();
 const ordered = [...people].sort((a,b) => a.component_generation - b.component_generation || a.id - b.id);
 for (const p of ordered) {
  if (!p.component_generation) continue;
  const inherited = new Set();
  const segment = segments[p.segment];
  if (segment) inherited.add(segment.start);
  else for (const parent of parents.get(p.id) || []) {
   for (const id of origins.get(parent) || []) inherited.add(id);
  }
  if (!inherited.size) inherited.add(p.id);
  origins.set(p.id, [...inherited]);
  for (const id of inherited) founders.set(id, null);
 }
 let index = 0;
 for (const id of [...founders.keys()].sort((a,b) => a-b)) {
  founders.set(id, `hsl(${(index++ * 137.508) % 360} 60% 41%)`);
 }
 return {origins, founders};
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
  layers.push({generation, radius, labelAngle:start});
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
 return {positions, layers, links:generationFamilyLinks(positions, families)};
}
