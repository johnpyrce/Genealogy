"""Summarize catalogued sources and person/family citations in Family Profile."""

from collections import Counter, defaultdict
import re

from scripts.family_profile_coverage import profile_source_records
from scripts.lib.genealogy_data import family_source_ids, load_relationship_evidence, load_sources, person_source_ids


# Match the source description itself. An event with a citation does not establish
# the kind of document that supplied it.
SOURCE_KINDS = (
    ("Census", r"\bcensus\b|spis ludności"),
    ("Passenger lists", r"passenger|ship manifest"),
    ("Citizenship records", r"naturali[sz]ation|citizenship"),
    ("Parish registers", r"parish|baptism|christening|church register|księgi parafialne"),
    ("Civil birth records", r"birth (?:certificate|index|record|register)|births\b|akt urodzenia"),
    ("Marriage records", r"marriage|wedding|małżeństw"),
    ("Death records", r"death (?:certificate|index|record|register)|deaths\b|akt zgonu"),
    ("Burial records", r"cemetery|grave|burial|cmentarz"),
    ("Newspapers", r"newspaper|obituar|gazette"),
    ("Military records", r"military|draft registration|muster roll"),
    ("Family trees", r"family tree|pedigree|gedcom|drzewo genealogiczne"),
)


def source_kind(description):
    matches = [kind for kind, pattern in SOURCE_KINDS if re.search(pattern, description, re.I)]
    return " / ".join(matches) or "Other or unidentified"


def registry_research(profile_families):
    members = {family["id"]: family["parents"] + family["children"] for family in profile_families}
    people = defaultdict(set)
    for person, sources in person_source_ids().items():
        for source in sources:
            people[source].add(person)
    linked_people = {source: len(ids) for source, ids in people.items()}
    for evidence in load_relationship_evidence():
        if evidence["relationship"] == "family":
            ids = members[int(evidence["family_id"])]
        else:
            ids = [int(evidence[field]) for field in ("person_id", "related_person_id") if evidence[field]]
        people[evidence["source_id"]].update(ids)
    families = Counter(s for ids in family_source_ids().values() for s in ids)
    entries = []
    for key, source in load_sources().items():
        entries.append(dict(kind=source["source_type"].capitalize() if source["source_type"] != "GEDCOM"
                            else "Tree export (GEDCOM)", title=source["display_name"],
                            reference=key, people=sorted(people[key]), links=linked_people.get(key, 0) + families[key]))
    return dict(entries=entries, suggestions=unused_kinds(entries, {
        "Census": "The Pyrce history identifies the 1930 Chicago household at 2406 S. Spaulding Ave., sheet 19-A.",
        "Citizenship records": "The Pyrce history references Sophie Pyrch’s 1933 statement and 1938 naturalization papers.",
        "Parish registers": "Check the Muszyna Roman Catholic parish registers for the locality and years of a charted birth or marriage.",
    }))


def unused_kinds(entries, candidates):
    used = {kind for entry in entries if entry["links"] for kind in entry["kind"].split(" / ")}
    return [dict(kind=kind, reason=reason) for kind, reason in candidates.items() if kind not in used]


def gedcom_research(people, coverage_sources):
    entries = []
    candidates = {}
    leads = {
        "BIRT": ("Civil birth records", "Birth events appear in this tree. Check civil registration coverage for their places and dates."),
        "MARR": ("Marriage records", "Marriage events appear in this tree. Check marriage registers for the recorded localities."),
        "BAPM": ("Parish registers", "Baptisms appear in this tree. Check registers for the parish and denomination."),
        "DEAT": ("Death records", "Death events appear in this tree. Check local death registers or indexes."),
        "BURI": ("Burial records", "Burials appear in this tree. Check cemetery registers for the recorded places."),
        "IMMI": ("Passenger lists", "Immigration events appear in this tree. Check arrival lists for the route and period."),
        "CENS": ("Census", "Census events appear in this tree. Check schedules for the recorded years and places."),
        "NATU": ("Citizenship records", "Naturalization events appear in this tree. Check court and citizenship files."),
    }

    def citations(node):
        for child in node.children:
            if child.tag == "SOUR":
                if child.value:
                    yield child.value
            else:
                yield from citations(child)

    for label, records, ids in profile_source_records(people, coverage_sources):
        catalog = {record.xref: record for record in records if record.tag == "SOUR" and record.xref}
        links = Counter()
        linked_people = defaultdict(set)
        for record in records:
            if record.tag in {"INDI", "FAM"}:
                members = [record.xref] if record.tag == "INDI" else [
                    child.value for child in record.children if child.tag in {"HUSB", "WIFE", "CHIL"}
                ]
                for source in set(citations(record)):
                    links[source] += 1
                    linked_people[source].update(ids[member] for member in members if member in ids)
                for event in record.children:
                    if event.tag in leads and event.value.upper() != "N":
                        kind, reason = leads[event.tag]
                        candidates[kind] = reason
        for key in sorted(catalog.keys() | links.keys()):
            source = catalog.get(key)
            title = (source.get("TITL") or source.get("ABBR") or source.value or key) if source else key
            entries.append(dict(kind=source_kind(title), title=title,
                                reference=f"{label} {key}" if key.startswith("@") else label,
                                people=sorted(linked_people[key]), links=links[key]))
    return dict(entries=entries, suggestions=unused_kinds(entries, candidates))
