"""Prepare recorded facts and provenance for the standalone profile exporter."""

from collections import defaultdict
from datetime import date as today_date

from scripts.export_gedcom import date
from scripts.family_profile_coverage import FAMILY_EVENTS, PERSON_EVENTS, recorded_years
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


def latest_event_year(facts, tag):
    """Return a conservative upper year for a recorded event, if available."""
    dates = [value for event, _, children in facts if event == tag
             for field, value, _ in children if field == "DATE"]
    if not dates:
        return None
    bounds = []
    for value in dates:
        normalized = " ".join(value.upper().split())
        years = recorded_years(normalized)
        if not years or normalized.startswith("AFT ") or (
            normalized.startswith("FROM ") and " TO " not in normalized
        ):
            return None
        bounds.append(max(years) + (5 if normalized.startswith(("ABT ", "CAL ", "EST ")) else 0))
    return max(bounds)


def has_event_date(facts, tag):
    return any(field == "DATE" and value for event, _, children in facts if event == tag
               for field, value, _ in children)


def presumed_deaths(people, families, person_facts, family_facts, *, year=None):
    """Determine export-only death flags with their recorded or estimated basis."""
    year = today_date.today().year if year is None else year
    births = {}
    groups = defaultdict(list)
    family_dates = defaultdict(list)
    siblings = defaultdict(set)

    def group(person):
        return person["component"], person["component_generation"]

    for person in people:
        person_id = person["id"]
        facts = person_facts.get(person_id, [])
        birth = latest_event_year(facts, "BIRT")
        if birth is None and not has_event_date(facts, "BIRT"):
            birth = person["birth"]
        births[person_id] = birth
        if birth is not None and person["component_generation"]:
            groups[group(person)].append(birth)

    for family in families:
        children = family["children"]
        marriage = latest_event_year(family_facts.get(family["id"], []), "MARR")
        for parent in family["parents"]:
            if marriage is not None:
                family_dates[parent].append((marriage, "marriage"))
            family_dates[parent].extend((births[child], "child's birth") for child in children
                                        if births.get(child) is not None)
        for child in children:
            siblings[child].update(other for other in children if other != child)

    result = {}
    for person in people:
        person_id = person["id"]
        facts = person_facts.get(person_id, [])
        if person["death"] is not None or any(tag == "DEAT" and (value or children)
                                               for tag, value, children in facts):
            continue  # Existing death facts take precedence.
        if any(tag in {"BURI", "CREM"} and (value or children) for tag, value, children in facts):
            result[person_id] = "Death indicated by recorded burial or cremation."
            continue
        birth = births[person_id]
        if birth is not None and year - birth > 110:
            result[person_id] = f"Presumed deceased: latest recorded birth year {birth} is over 110 years ago."
            continue
        milestones = family_dates[person_id]
        if milestones and all(year - event_year > 95 and (birth is None or birth <= event_year)
                              for event_year, _ in milestones):
            event_year, event = max(milestones)
            result[person_id] = f"Presumed deceased: recorded {event} by {event_year}, over 95 years ago."
            continue
        if birth is not None or has_event_date(facts, "BIRT") or milestones:
            continue  # Do not override dated or unresolved birth evidence.
        cohort = groups[group(person)]
        if not person["component_generation"] or len(cohort) < 2:
            continue
        earliest, latest = min(cohort), max(cohort)
        # Extend the observed spread by at least 15 years; only use consistent
        # generations in the same connected family. A dated sibling can widen
        # the upper bound to accommodate children born decades apart.
        upper = latest + max(15, (latest - earliest + 1) // 2)
        sibling_dates = [births[other] for other in siblings[person_id] if births.get(other) is not None]
        if sibling_dates:
            upper = max(upper, max(sibling_dates) + 35)
        if year - upper > 110:
            result[person_id] = (f"Presumed deceased: generation birth years {earliest}-{latest}; "
                                 f"conservative estimated latest birth year {upper} is over 110 years ago.")
    return result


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
