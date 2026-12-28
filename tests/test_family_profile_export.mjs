import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../scripts/templates/family_profile_export.js', import.meta.url), 'utf8');
const {profileCsv, profileTreeText, profileGedcom} = runInNewContext(script + '\n({profileCsv, profileTreeText, profileGedcom})');

test('CSV preserves table values, quoting and embedded line breaks', () => {
 assert.equal(profileCsv(['Name', 'FamilySearch ID'], [['Łucja, "Lusia"\nKowal', '—']]),
  '"Name","FamilySearch ID"\r\n"Łucja, ""Lusia""\nKowal","—"\r\n');
});

test('GEDCOM retains the selected child and mother, reciprocal links and provenance', () => {
 const people = [
  {id:3, first:'Łucja', surname:'Kowal', familysearch_ids:['ABCD-123']},
  {id:2, first:'Maria', surname:'Kowal', familysearch_ids:[]},
 ];
 const subset = profileGedcom(people, {
  families:[{id:1, children:[3,4]}],
  export_facts:{
   parent_slots:{1:[1,2]},
   people:{3:[['BIRT','',[['DATE','ABT 1840',[]],['SOUR','Birth register',[['PAGE','15',[]]]]]]]},
   families:{},
  },
 });
 assert.match(subset, /0 @I3@ INDI\r\n1 NAME Łucja \/Kowal\//);
 assert.match(subset, /2 DATE ABT 1840\r\n2 SOUR @S1@\r\n3 PAGE 15/);
 assert.match(subset, /1 _FSFTID ABCD-123\r\n1 FAMC @F1@/);
 assert.match(subset, /0 @I2@ INDI\r\n1 NAME Maria \/Kowal\/\r\n1 FAMS @F1@/);
 assert.match(subset, /0 @F1@ FAM\r\n1 WIFE @I2@\r\n1 CHIL @I3@/);
 assert.match(subset, /0 @S1@ SOUR\r\n1 TITL Birth register\r\n0 TRLR/);
 assert.doesNotMatch(subset, /@I[14]@/);
});

test('Chart text keeps alternative family records and omits people outside the export', () => {
 const people = [
  {id:2, first:'Maria', surname:'Kowal'},
  {id:3, first:'Łucja', surname:'Kowal', birth:1840},
  {id:5, first:'Jan', surname:'Żak'},
 ];
 const text = profileTreeText(people, {
  gedcom:'example.ged',
  families:[{id:1, children:[3,4]}, {id:2, children:[3]}],
  export_facts:{parent_slots:{1:[1,2], 2:[5,null]}, families:{2:[['NOTE','Alternative account',[]]]}},
 });
 assert.match(text, /Family 1\n  Partner 2: Person 2 · Maria Kowal\n  Child: Person 3 · Łucja Kowal \(born 1840\)/);
 assert.match(text, /Family 2\n  Partner 1: Person 5 · Jan Żak\n  Child: Person 3[^\n]*\n  Note: Alternative account/);
 assert.doesNotMatch(text, /Person [14] ·|died/);
});

test('GEDCOM exports a presumed death with its reason and no invented date', () => {
 const people = [{id:1, first:'Jan', surname:'Żak', familysearch_ids:[]}];
 const output = profileGedcom(people, {
  families:[], export_facts:{parent_slots:{}, people:{1:[['DEAT','',[]]]}, families:{},
   presumed_deaths:{1:'Presumed deceased: generation estimate.'}},
 });
 assert.match(output, /1 DEAT Y\r\n2 NOTE Presumed deceased: generation estimate\./);
 assert.equal((output.match(/1 DEAT/g) || []).length, 1);
 assert.doesNotMatch(output, /2 DATE/);
});
