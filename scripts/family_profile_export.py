"""Prepare recorded facts and provenance for the standalone profile exporter."""

from collections import defaultdict

from scripts.export_gedcom import date
from scripts.family_profile_coverage import FAMILY_EVENTS, PERSON_EVENTS
from scripts.lib.genealogy_data import family_source_ids, load_sources, person_source_ids


def gedcom_export_facts(people, families, sources):
    """Return fact trees with external source and note references resolved inline."""
    raw = defaultdict(list)
    for label, records in sources:
        references = {record.xref: record for record in records if record.xref}

        def export_entry(node):
            value = node.value
            if value.startswith("@") and value.endswith("@") and not value.startswith("@@"):
                target = references.get(value)
                if not target or node.tag not in {"NOTE", "SOUR"} or target.tag != node.tag:
                    return None
                value = target.get("TITL") or target.value or f"{label} {target.xref}"
            children = []
            for child in node.children:
                if child.tag in DETAIL_TAGS:
                    entry = export_entry(child)
                    if entry is not None:
                        children.append(entry)
            return [node.tag, value, children]

        for record in records:
            if record.tag not in {"INDI", "FAM"}:
                continue
            reference = record.xref if len(sources) == 1 else f"{label} {record.xref}"
            for node in record.children:
                if node.tag in RECORD_TAGS[record.tag]:
                    entry = export_entry(node)
                    if entry is not None and entry not in raw[reference]:
                        raw[reference].append(entry)
    def facts_for(owners):
        facts = {}
        for owner in owners:
            entries = []
            for reference in owner.get("reference", "").split("; "):
                for entry in raw.get(reference, ()):
                    if entry not in entries:
                        entries.append(entry)
            facts[owner["id"]] = entries
        return facts

    return facts_for(people), facts_for(families)


DETAIL_TAGS = {
    "DATE", "PLAC", "MAP", "LATI", "LONG", "TYPE", "CAUS", "AGE", "GIVN", "SURN",
    "NPFX", "NSFX", "SPFX", "NICK", "NOTE", "SOUR", "PAGE", "QUAY", "DATA", "TEXT",
}
RECORD_TAGS = {
    "INDI": set(PERSON_EVENTS) | {"NAME", "SEX", "NOTE", "SOUR", "UID", "_UID"},
    "FAM": set(FAMILY_EVENTS) | {"NOTE", "SOUR"},
}


def build_export_facts(people, families, sources):
    if sources:
        return gedcom_export_facts(people, families, sources)
    catalog = load_sources()

    def citations(ids):
        return [
            ["SOUR", catalog[source]["display_name"], [["PAGE", catalog[source]["file_name"], []]]]
            for source in ids if source in catalog
        ]

    person_sources = person_source_ids()
    people_facts = {}
    for person in people:
        person_id = person["id"]
        facts = citations(person_sources.get(person_id, []))
        if person.get("note"):
            facts.append(["NOTE", person["note"], []])
        for field, tag in (("birth", "BIRT"), ("death", "DEAT")):
            if person[field] is not None:
                year = str(person[field])
                recorded = date(year, person_id, tag)
                facts.append([tag, "", [["DATE", recorded if recorded.endswith(year) else year, []]]])
        people_facts[person_id] = facts
    family_sources = family_source_ids()
    return people_facts, {family["id"]: citations(family_sources.get(family["id"], [])) for family in families}
