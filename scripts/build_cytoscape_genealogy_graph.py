"""Generate a Cytoscape.js version of the interactive genealogy graph."""

from __future__ import annotations

import json
import re
from pathlib import Path
from shutil import copyfile

from scripts.build_generation_overview import generation_layout
from scripts.lib.genealogy_data import ROOT, REGISTRIES, load_registry_csv

OUTPUT = ROOT / "artifacts" / "interactive" / "genealogy_relationship_graph.html"
TEMPLATE = ROOT / "scripts/templates/cytoscape_genealogy_graph.html"
FAMILY_SIDE_PANEL_STYLE = TEMPLATE.with_name("family_side_panel.css")
CYTOSCAPE_URL = "https://unpkg.com/cytoscape@3.30.4/dist/cytoscape.min.js"
HELP_OUTPUT = OUTPUT.with_name("genealogy_relationship_graph_help.html")
HELP_TEMPLATE = Path(__file__).with_name("templates") / "cytoscape_genealogy_graph_help.html"
HELP_IMAGE = Path(__file__).with_name("templates") / "cytoscape_genealogy_graph_elements.png"


def add_person_sources(
    people: list[dict[str, str]],
    families: list[dict[str, str]],
    evidence: list[dict[str, str]],
    person_evidence: list[dict[str, str]],
) -> None:
    """Collect explicit person citations and supported family memberships."""
    memberships = {person["id"]: set() for person in people}
    families_by_id = {family["id"]: family for family in families}
    for row in [*person_evidence, *evidence]:
        ids = [row.get("person_id"), row.get("related_person_id")]
        if row.get("relationship") == "family":
            family = families_by_id[row["family_id"]]
            ids.extend([family["father_id"], family["mother_id"], *family["children_ids"].split(";")])
        for person_id in ids:
            if person_id in memberships:
                memberships[person_id].add(row["source_id"])
    for person in people:
        person["source_ids"] = ";".join(sorted(memberships[person["id"]]))


def add_readable_family_evidence(
    evidence: list[dict[str, str]],
    people: list[dict[str, str]],
    person_evidence: list[dict[str, str]],
) -> None:
    """Add display summaries without changing the original source transcriptions."""
    people_by_id = {person["id"]: person for person in people}
    identities = {}
    for row in person_evidence:
        match = re.fullmatch(r"GEDCOM (@[^@]+@)", row["location"])
        if match:
            identities.setdefault((row["source_id"], match[1]), set()).add(row["person_id"])
    for row in evidence:
        lines = row["transcription"].splitlines()
        if not lines or not re.fullmatch(r"0 @[^@]+@ FAM", lines[0]):
            continue
        summary = []
        for line in lines[1:]:
            match = re.fullmatch(r"1 (HUSB|WIFE|CHIL) (@[^@]+@)", line)
            if not match:
                continue
            role, reference = match.groups()
            ids = identities.get((row["source_id"], reference), set())
            person = people_by_id.get(next(iter(ids))) if len(ids) == 1 else None
            name = " ".join(filter(None, [person["first_name"], person["surname"]])) if person else ""
            label = {"HUSB": "Husband", "WIFE": "Wife", "CHIL": "Child"}[role]
            summary.append(f"{label}: {name or 'Unresolved person ' + reference}")
        if summary:
            row["summary"] = "\n".join(summary)


def add_family_generations(
    people: list[dict[str, str]], families: list[dict[str, str]]
) -> None:
    """Align families to the same reference generations as the generation overview."""
    links = [
        (
            int(family["father_id"]) if family["father_id"] else None,
            int(family["mother_id"]) if family["mother_id"] else None,
            [int(child) for child in family["children_ids"].split(";") if child],
            family["branch_role"],
        )
        for family in families
    ]
    placements = generation_layout([{"id": int(person["id"])} for person in people], links)
    for family, (father, mother, children, _) in zip(families, links, strict=True):
        generations = {placements[parent]["generation"] for parent in (father, mother) if parent is not None}
        generations.update(placements[child]["generation"] - 1 for child in children)
        generation = generations.pop() if len(generations) == 1 else 0
        family["generation"] = str(generation) if generation > 0 else ""


def dataset() -> dict[str, list[dict[str, str]]]:
    """Load the registry tables embedded in the standalone graph page."""
    files = {
        "people": "people.csv",
        "families": "families.csv",
        "evidence": "relationship_evidence.csv",
        "sources": "sources.csv",
    }
    result = {}
    for name, file_name in files.items():
        result[name] = load_registry_csv(REGISTRIES / file_name)[1]
    person_evidence = load_registry_csv(REGISTRIES / "person_source_evidence.csv")[1]
    add_readable_family_evidence(result["evidence"], result["people"], person_evidence)
    add_person_sources(result["people"], result["families"], result["evidence"], person_evidence)
    add_family_generations(result["people"], result["families"])
    return result


def render_html(
    data: dict[str, list[dict[str, str]]],
    *,
    embedded: bool = False,
    source_name: str | None = None,
    shared_profile: bool = False,
    cytoscape_source: str | None = None,
) -> str:
    """Embed graph data in the viewer template."""
    graph_data = {**data, "sourceName": source_name}
    if shared_profile:
        graph_data["sharedProfile"] = True
        graph_data["people"] = [
            {key: person[key] for key in ("id", "note", "source", "source_ids") if key in person}
            for person in data["people"]
        ]
        graph_data["families"] = [
            {key: family[key] for key in ("id", "generation", "note") if key in family}
            | {"hasFather": bool(family["father_id"]), "hasMother": bool(family["mother_id"])}
            for family in data["families"]
        ]
    payload = json.dumps(graph_data, ensure_ascii=False)
    payload = payload.replace("<", "\\u003c")
    help_link = "" if embedded else f' <a href="{HELP_OUTPUT.name}">Help and guide</a>'
    panel_style = FAMILY_SIDE_PANEL_STYLE.read_text(encoding="utf-8") if shared_profile else ""
    cytoscape_script = (
        f"<script>{cytoscape_source}</script>" if cytoscape_source is not None
        else f'<script src="{CYTOSCAPE_URL}"></script>'
    )
    return (
        TEMPLATE.read_text(encoding="utf-8")
        .replace("__CYTOSCAPE_SCRIPT__", cytoscape_script)
        .replace("__FAMILY_SIDE_PANEL_CSS__", panel_style)
        .replace("__GRAPH_BODY_CLASS__", "embedded-graph" if embedded else "")
        .replace("__GRAPH_HELP_LINK__", help_link)
        .replace("__GRAPH_DATA__", payload)
    )


def render_help() -> str:
    """Return the companion user guide with a link back to the viewer."""
    return HELP_TEMPLATE.read_text(encoding="utf-8").replace("__GRAPH_FILE__", OUTPUT.name)


def main() -> None:
    OUTPUT.write_text(render_html(dataset()), encoding="utf-8")
    HELP_OUTPUT.write_text(render_help(), encoding="utf-8")
    copyfile(HELP_IMAGE, HELP_OUTPUT.with_name(HELP_IMAGE.name))
    print(f"Wrote {OUTPUT.name}")


if __name__ == "__main__":
    main()
