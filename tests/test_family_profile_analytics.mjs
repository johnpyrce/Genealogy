import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../scripts/templates/family_profile_analytics.js', import.meta.url), 'utf8');
const analytics = runInNewContext(source + '\nprofileAnalytics');
const combineSelection = runInNewContext(source + '\ncombineProfileSelection');

test('selection operations distinguish an empty result from a cleared selection', () => {
 const prior = new Set([1, 2]);
 const matches = new Set([2, 3]);
 assert.deepEqual([...combineSelection(prior, matches, 'replace')], [2, 3]);
 assert.deepEqual([...combineSelection(prior, matches, 'add')], [1, 2, 3]);
 assert.deepEqual([...combineSelection(prior, matches, 'intersect')], [2]);
 assert.deepEqual([...combineSelection(prior, matches, 'subtract')], [1]);
 for (const mode of ['replace', 'add', 'intersect', 'subtract']) {
  assert.deepEqual([...combineSelection(null, matches, mode)], [2, 3]);
 }
 const empty = combineSelection(prior, prior, 'subtract');
 assert.equal(empty.size, 0);
 assert.equal(combineSelection(empty, matches, 'intersect').size, 0);
 assert.deepEqual([...combineSelection(empty, matches, 'add')], [2, 3]);
 assert.deepEqual([...prior], [1, 2]);
});

test('analytic observations link the people at the grain of each measure', () => {
 const people = [
  {id:1, first:'Wawrzyniec', surname:'Gościński', group:'Gościński', birth:1800, death:1880},
  {id:2, first:'Teresa', surname:'Rams', group:'Rams', birth:1804, death:null},
  {id:3, first:'Jan', surname:'Gościński', group:'Gościński', birth:1820, death:1822},
  {id:4, first:'Anna', surname:'Gościńska', group:'Gościński', birth:1828, death:null},
  {id:5, first:'Jan', surname:'Gościński', group:'Gościński', birth:null, death:null},
 ];
 const families = [
  {parents:[1,2], children:[3,4]},
  {parents:[1,2], children:[3]},
  {parents:[4], children:[5]},
  {parents:[2], children:[]},
 ];
 const charts = analytics({people, families});
 assert.equal(charts.length, 9);
 function observations(index, label) {
  const bin = charts[index].bins.find(bin => bin.label === label);
  return JSON.parse(JSON.stringify(bin.observations));
 }
 assert.deepEqual(observations(0, '2'), [[1,2,3,4]]);
 assert.deepEqual(observations(1, '5–9 years'), [[1,2,3,4]]);
 assert.deepEqual(observations(2, '4–5 years'), [[1,2]]);
 assert.deepEqual(observations(3, '20–24'), [[1,3],[2,4]]);
 assert.deepEqual(observations(4, 'Wawrzyniec Gościński (1800)'), [[1,3],[1,4],[1,5]]);
 assert.deepEqual(observations(5, '0–9 years'), [[3]]);
 assert.deepEqual(observations(6, '1810s'), []);
 assert.deepEqual(observations(6, '1820s'), [[3],[4]]);
 assert.deepEqual(observations(7, 'Gościński'), [[1],[3],[4],[5]]);
 assert.deepEqual(observations(8, 'Jan'), [[3],[5]]);
});
