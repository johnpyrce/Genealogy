import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../scripts/templates/family_profile_planner.js', import.meta.url), 'utf8');
const plan = runInNewContext(script + '\nplanExtractions');
const people = [1,2,3,4,5].map(id => ({id, familysearch_url:true, familysearch_ids:['ROOT-00' + id]}));
const families = [{parents:[1,2],children:[3,4]}, {parents:[3],children:[5]}];
const settings = {parents:1,children:2,spouses:false};
const history = {first:{start:'ROOT-003',parents:1,children:1}};
const file = {key:'first',people:[1,2,3,4,5],families};

test('depth limits keep terminal people open and leave spouse assumptions explicit', () => {
 const result = plan({people,families,extractions:[file]},history,settings);
 assert.deepEqual([...result.sampled], ['3/parents','3/children']);
 assert.equal(result.reports.get('first').extra,1);
 const spouses = plan({people,families,extractions:[file]},history,{...settings,spouses:true});
 assert.ok(spouses.sampled.has('3/spouses'));
});

test('a later file revealing another parent reopens that boundary', () => {
 const partial = {...file, families:[{parents:[1],children:[3]},families[1]]};
 const result = plan({people,families,extractions:[partial]},history,settings);
 assert.equal(result.reports.get('first').discrepancies,1);
 assert.deepEqual([...result.sampled],['3/children']);
});

test('batch ranks have disjoint marginal gains and skip ambiguous IDs', () => {
 const data = {people:people.map(p => ({...p,familysearch_url:p.id !== 1})),families,extractions:[]};
 const {ranks} = plan(data,{},settings);
 assert.equal(ranks[0].root,2);
 assert.equal(ranks[0].overlap,4);
 assert.equal(ranks[0].count,4);
 assert.ok(!ranks.some(r => r.root === 1));
 const keys = ranks.flatMap(rank => rank.additions.map(([key]) => key));
 assert.equal(new Set(keys).size,keys.length);
});

test('cycles terminate and zero depth offers no requests', () => {
 const data = {people,families:[...families,{parents:[5],children:[1]}],extractions:[]};
 assert.equal(plan(data,{},{parents:0,children:0}).ranks.length,0);
 assert.ok(plan(data,{},{parents:50,children:50}).ranks.every(rank => rank.overlap <= people.length));
});
