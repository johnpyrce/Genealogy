import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../scripts/templates/family_profile_export.js', import.meta.url), 'utf8');
const {profileCsv, profileGedcom} = runInNewContext(script + '\n({profileCsv, profileGedcom})');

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
