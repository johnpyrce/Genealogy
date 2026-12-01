function profileCsv(headers, rows) {
 const cell = value => '"' + String(value).replaceAll('"', '""') + '"';
 return [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

function profileGedcom(people, data) {
 const output = ['0 HEAD', '1 SOUR FAMILY-PROFILE', '1 GEDC', '2 VERS 5.5.1',
  '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8'];
 const xref = (kind, id) => `@${kind}${id}@`;
 const selected = new Map(people.map(person => [person.id, []]));
 const families = [], sources = new Map();
 for (const family of data.families) {
  const links = new Map();
  data.export_facts.parent_slots[family.id].forEach((id, slot) => {
   if (selected.has(id)) links.set(id, slot === 0 ? 'HUSB' : 'WIFE');
  });
  for (const id of family.children) {
   if (selected.has(id) && !links.has(id)) links.set(id, 'CHIL');
  }
  if (links.size < 2) continue;
  for (const [id, role] of links) {
   selected.get(id).push(`1 ${role === 'CHIL' ? 'FAMC' : 'FAMS'} ${xref('F', family.id)}`);
  }
  families.push([family.id, links]);
 }

 function fact(level, [tag, value, children]) {
  if (tag === 'SOUR' && value) {
   if (!sources.has(value)) sources.set(value, xref('S', sources.size + 1));
   output.push(`${level} SOUR ${sources.get(value)}`);
   for (const child of children) fact(level + 1, child);
   return;
  }
  // Split long text into continuation lines without breaking Unicode characters.
  for (const [i, part] of value.split(/\r\n|\r|\n/).entries()) {
   const chunks = part.match(/[\s\S]{1,54}/gu) || [''];
   for (const [j, chunk] of chunks.entries()) {
    const prefix = j ? `${level+1} CONC` : i ? `${level+1} CONT` : `${level} ${tag}`;
    output.push(chunk ? `${prefix} ${chunk}` : prefix);
   }
  }
  for (const child of children) fact(level + 1, child);
 }
 for (const person of people) {
  output.push(`0 ${xref('I', person.id)} INDI`);
  const facts = data.export_facts.people[person.id] || [];
  if (!facts.some(([tag]) => tag === 'NAME') && (person.first || person.surname)) {
   const name = [person.first, person.surname && `/${person.surname}/`].filter(Boolean).join(' ');
   fact(1, ['NAME', name, []]);
  }
  for (const entry of facts) fact(1, entry);
  for (const id of person.familysearch_ids) fact(1, ['_FSFTID', id, []]);
  output.push(...selected.get(person.id));
 }
 for (const [id, members] of families) {
  output.push(`0 ${xref('F', id)} FAM`);
  for (const [personId, role] of members) output.push(`1 ${role} ${xref('I', personId)}`);
  for (const entry of data.export_facts.families[id] || []) fact(1, entry);
 }
 for (const [title, id] of sources) {
  output.push(`0 ${id} SOUR`);
  fact(1, ['TITL', title, []]);
 }
 output.push('0 TRLR');
 return output.join('\r\n') + '\r\n';
}

function downloadProfileExport(content, extension, mimeType) {
 const url = URL.createObjectURL(new Blob([content], {type:mimeType}));
 const link = document.createElement('a');
 link.href = url;
 link.download = `family-profile-people.${extension}`;
 document.body.append(link);
 link.click();
 link.remove();
 setTimeout(() => URL.revokeObjectURL(url), 1000);
}
