"""Build the Family Profile source inventory and prototype research leads."""

from collections import defaultdict

from scripts.lib.genealogy_data import family_source_ids, load_sources, person_source_ids


def row(branch, kind, status, source, question, coverage, detail, *, people=(), url=""):
    return dict(branch=branch, kind=kind, status=status, source=source, question=question,
                coverage=coverage, detail=detail, people=sorted(people), url=url)


def registry_research():
    people_by_source = defaultdict(set)
    for person_id, sources in person_source_ids().items():
        for source in sources:
            people_by_source[source].add(person_id)
    families_by_source = defaultdict(set)
    for family_id, sources in family_source_ids().items():
        for source in sources:
            families_by_source[source].add(family_id)

    inventory = []
    for source_id, source in load_sources().items():
        people = people_by_source[source_id]
        families = families_by_source[source_id]
        kind = "Tree export" if source["source_type"] == "GEDCOM" else "Family chart"
        inventory.append(row(
            source["scope"] if kind == "Family chart" else "All imported branches", kind,
            "Cited" if people or families else "Located, needs linking",
            f"{source_id} · {source['display_name']}", "What does this source document?",
            f"{len(people)} people · {len(families)} families with registry evidence",
            f"{source['file_name']} · {source['scope']}", people=people,
        ))
    return inventory + [
        row("Pyrce", "Census", "Located, needs linking", "1930 U.S. census",
            "Who lived in the Pyrce household?", "Chicago, Illinois · 1930",
            "Pyrce family history cites sheet 19-A, enumeration district 16-824, "
            "2406 S. Spaulding Ave.", people=(22, 78)),
        row("Pyrce", "Citizenship", "Located, needs linking", "Sophie Pyrch’s citizenship papers",
            "What did Sophie report about the family’s arrival?", "Chicago, Illinois · 1933, 1938",
            "Pyrce family history cites the 1933 statement, page 3, and the reverse of the "
            "March 22, 1938 naturalization record.", people=(22,)),
        row("Pyrce", "Passenger manifest", "Located, needs linking", "Kaiser Wilhelm II manifest",
            "Is the passenger Zofia Goscinska the same person?", "New York · February 4, 1913",
            "Line 2 records age 18 and a destination of Sioux City, Iowa. The family history "
            "describes the identity as unresolved. Compare the entry with the citizenship papers."),
        row("Pyrce", "Passenger manifest", "Located, needs linking", "Pretoria manifest",
            "Is the passenger Josef Pyrc the same person?", "New York · December 13, 1905",
            "Line 5 records Josef Pyrc, age 23. The 1933 citizenship statement gives Joseph’s "
            "arrival as 1911. Keep the 1905 entry as a possible match."),
        *[
            row("Pyrce", "Census", "Possible source, coverage unverified", f"{year} U.S. census",
                "Can the Pyrce household be located in another census?", f"Chicago, Illinois · {year}",
                "Start with the known 1930 address and recorded surname variants. "
                "Confirm the household and log which addresses and spellings were searched.")
            for year in (1920, 1940)
        ],
        row("Gościński", "Parish register", "Cataloged, needs searching", "Muszyna Roman Catholic parish registers",
            "Can parish records corroborate a charted relationship?", "Muszyna · verify locality and volume dates",
            "Skanoteka catalogs the registers as collection 5319. Check parish jurisdiction, "
            "denomination and the dates covered by the relevant volume before searching.",
            url="https://skanoteka.genealodzy.pl/id4760"),
    ]


def gedcom_research(coverage_sources, person_facts, family_facts, families):
    def citations(facts):
        for tag, value, children in facts:
            if tag == "SOUR" and value:
                yield value
            yield from citations(children)

    people_by_source = defaultdict(set)
    for person_id, facts in person_facts.items():
        for source in citations(facts):
            people_by_source[source].add(person_id)
    for family in families:
        members = family["parents"] + family["children"]
        for source in citations(family_facts.get(family["id"], [])):
            people_by_source[source].update(members)

    return [
        row("All imported branches", "Tree export", "Loaded tree", label,
            "Which file supplied this tree?", "Loaded GEDCOM",
            "See the listed citations for sources referenced by facts in this profile.")
        for label, _ in coverage_sources
    ] + [
        row("All imported branches", "GEDCOM citation", "Cited", source,
            "Which imported facts cite this source?", f"{len(people)} linked people in this profile",
            "Source title from a person or family fact in the loaded GEDCOM.", people=people)
        for source, people in sorted(people_by_source.items())
    ]
