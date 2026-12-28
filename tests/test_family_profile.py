"""Regression coverage for the standalone family profile computation and HTML."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from scripts.build_family_profile import (
    TEMPLATE,
    build_data,
    compute_segments,
    load_families_with_roles,
    render_html,
)
from scripts.build_generation_overview import generation_layout
from scripts.family_profile_export import presumed_deaths
from scripts.build_cytoscape_genealogy_graph import render_html as render_graph_html
from scripts.lib.genealogy_data import load_people

GEDCOM = """0 HEAD
1 CHAR UTF-8
0 @P1@ INDI
1 NAME Jan /Żak/
1 BIRT
2 DATE 1900
0 @P2@ INDI
1 NAME Anna /Żak/
1 BIRT
2 DATE ABT 1930
0 @P3@ INDI
1 NAME Maria /Rams/
0 @F9@ FAM
1 WIFE @P1@
1 CHIL @P2@
0 TRLR
"""


def person(person_id, name="Test", group="Test", birth=None, death=None):
    return dict(id=person_id, first=name, surname=name, surname_group=group,
                birth=birth, death=death, note="", source="test")


class PresumedDeathTests(unittest.TestCase):
    def test_date_rules_then_generation_bounds(self):
        def member(pid, birth=None, generation=1, component=1, death=None):
            return dict(id=pid, birth=birth, death=death, component=component,
                        component_generation=generation)

        people = [member(1, 1850), member(2, 1880), member(3), member(4, 1916),
                  member(5, generation=2), member(6, 1900, generation=3),
                  member(7, generation=3), member(8, component=2), member(9, death=2001),
                  member(10, generation=4), member(11, generation=0), member(12, generation=5),
                  member(13, generation=6), member(14, 1950, generation=6)]
        facts = {4: [["BIRT", "", [["DATE", "1916", []]]]],
                 8: [["BURI", "Y", []]],
                 10: [["BIRT", "", [["DATE", "AFT 1890", []]]]],
                 11: [["BIRT", "", [["DATE", "ABT 1880", []]]]]}
        families = [dict(id=1, parents=[5], children=[6]),
                    dict(id=2, parents=[12], children=[]),
                    dict(id=3, parents=[13], children=[14])]
        family_facts = {2: [["MARR", "", [["DATE", "BET 1910 AND 1920", []]]]]}
        result = presumed_deaths(people, families, facts, family_facts, year=2026)
        self.assertEqual(set(result), {1, 2, 5, 6, 8, 11, 12})
        self.assertIn("child's birth", result[5])
        self.assertIn("burial", result[8])
        self.assertIn("1885", result[11])
        self.assertIn("marriage", result[12])

    def test_generation_uses_spread_and_same_component(self):
        people = [dict(id=pid, birth=birth, death=None, component=component,
                       component_generation=generation)
                  for pid, birth, component, generation in [(1, 1830, 1, 2), (2, 1860, 1, 2),
                      (3, None, 1, 2), (4, None, 2, 2), (5, None, 1, 0), (6, 1888, 1, 3),
                      (7, None, 1, 2)]]
        families = [dict(id=1, parents=[], children=[6, 7])]
        result = presumed_deaths(people, families, {}, {}, year=2026)
        self.assertIn("1830-1860", result[3])
        self.assertIn("1875", result[3])
        self.assertNotIn(4, result)
        self.assertNotIn(5, result)
        self.assertNotIn(7, result)


class SegmentComputationTests(unittest.TestCase):
    def test_single_chain_assigns_one_segment_including_partner(self):
        people = [person(i, group="Line") for i in (1, 2, 3, 4, 5)]
        families = [
            (1, 2, [3], "main_line"),
            (3, 5, [4], "main_line"),
        ]
        placements = generation_layout(people, families)
        assignment, segments, inconsistencies = compute_segments(people, families, placements)
        self.assertEqual(assignment, {1: 0, 2: 0, 3: 0, 4: 0, 5: 0})
        self.assertEqual(len(segments), 1)
        self.assertEqual(segments[0]["label"], "Test Test")
        self.assertEqual(inconsistencies, [])

    def test_two_disjoint_main_lines_make_two_segments(self):
        people = [person(i, group="A" if i < 5 else "B") for i in range(1, 11)]
        families = [
            (1, None, [2], "main_line"),
            (2, None, [3], "main_line"),
            (6, None, [7], "main_line"),
            (7, None, [8], "main_line"),
        ]
        placements = generation_layout(people, families)
        assignment, segments, inconsistencies = compute_segments(people, families, placements)
        self.assertEqual(assignment[1], assignment[3])
        self.assertEqual(assignment[6], assignment[8])
        self.assertNotEqual(assignment[1], assignment[6])
        self.assertEqual(len(segments), 2)
        self.assertEqual(inconsistencies, [])

    def test_contradictory_main_line_cycle_is_reported_not_assigned(self):
        people = [person(i, group="Loop") for i in (1, 2, 3, 4)]
        families = [
            (1, None, [3], "main_line"),
            (3, None, [1], "main_line"),  # cycle: each heads and is child
        ]
        placements = generation_layout(people, families)
        assignment, segments, inconsistencies = compute_segments(people, families, placements)
        self.assertEqual(assignment, {})
        self.assertEqual(segments, [])
        self.assertEqual({i["person"] for i in inconsistencies}, {1, 3})
        for item in inconsistencies:
            self.assertIn(1, item["child_of"] + item["heads"])

    def test_non_main_line_families_are_never_assigned(self):
        people = [person(i, group="Side") for i in (1, 2, 3, 4)]
        families = [
            (1, None, [2], "collateral"),
            (3, None, [4], "spouse_ancestry"),
        ]
        placements = generation_layout(people, families)
        assignment, segments, inconsistencies = compute_segments(people, families, placements)
        self.assertEqual(assignment, {})
        self.assertEqual(segments, [])
        self.assertEqual(inconsistencies, [])

    def test_registry_families_carry_branch_roles(self):
        roles = {row[3] for row in load_families_with_roles()}
        self.assertEqual(roles, {"main_line", "collateral", "spouse_ancestry"})


class ProfileDataTests(unittest.TestCase):
    def test_gap_eligibility_preserves_qualified_years_and_death_evidence(self):
        text = GEDCOM.replace("2 DATE ABT 1930", "2 DATE ABT 1930\n2 PLAC Muszyna\n1 DEAT Y")
        text = text.replace("1 NAME Maria /Rams/", "1 NAME Maria /Rams/\n1 DEAT N")
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "gaps.ged"
            gedcom.write_text(text, encoding="utf-8")
            data = build_data(gedcom)
        ids = {person["first"]: person["id"] for person in data["people"]}
        gaps = data["coverage"]["sources"][0]["research_gaps"]
        self.assertEqual(gaps["Birth year"]["qualified"], [ids["Anna"]])
        self.assertIn(ids["Anna"], gaps["Birth year"]["recorded"])
        self.assertEqual(gaps["Birthplace"]["recorded"], [ids["Anna"]])
        self.assertEqual(gaps["Death year"]["eligible"], [ids["Anna"]])
        self.assertEqual(gaps["Death year"]["recorded"], [])
        self.assertEqual(gaps["Parent-family citation"]["eligible"], [ids["Anna"]])

    def test_research_inventory_counts_sources_and_identifies_unused_types(self):
        text = GEDCOM.replace("2 DATE 1900", "2 DATE 1900\n2 SOUR @S1@\n1 SOUR @S1@")
        text = text.replace("1 CHIL @P2@", "1 CHIL @P2@\n1 SOUR @S1@")
        text = text.replace("0 TRLR", "0 @S1@ SOUR\n1 TITL Parish baptism register\n"
                            "0 @S2@ SOUR\n1 TITL Parish baptism register\n0 TRLR")
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "research.ged"
            gedcom.write_text(text, encoding="utf-8")
            report = build_data(gedcom)["research"]
        self.assertEqual([(s["kind"], s["links"]) for s in report["entries"]],
                         [("Parish registers", 2), ("Parish registers", 0)])
        self.assertEqual([s["people"] for s in report["entries"]], [[1, 2], []])
        self.assertEqual([s["kind"] for s in report["suggestions"]], ["Civil birth records"])

    def test_geography_combines_unique_variants_and_keeps_conflicting_counties(self):
        text = GEDCOM.replace("2 DATE 1900", """2 DATE 1900
2 PLAC Justice, , Illinois
1 RESI
2 PLAC Justice, Cook, Illinois, United States
2 PLAC JUSTICE, COOK, ILLINOIS, United States of America
1 RESI
2 PLAC Naperville, DuPage, Illinois, United States
1 RESI
2 PLAC Naperville, Will, Illinois, United States
1 RESI
2 PLAC Naperville, Illinois, United States""")
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "places.ged"
            gedcom.write_text(text, encoding="utf-8")
            geography = build_data(gedcom)["geography"]
        self.assertEqual(geography["source_counts"], [4])
        places = {tuple(place["path"]): place["entries"] for place in geography["places"]}
        justice = places["United States", "Illinois", "Cook", "Justice"]
        self.assertEqual(len(justice), 2)
        self.assertEqual(sum(len(variants) for _, _, variants in justice), 3)
        self.assertIn(("United States", "Illinois", "Naperville"), places)
        self.assertIn(("United States", "Illinois", "DuPage", "Naperville"), places)
        self.assertIn(("United States", "Illinois", "Will", "Naperville"), places)

    def test_coverage_retains_gedcom_details_and_counts_at_the_right_grain(self):
        text = GEDCOM.replace("2 DATE 1900", """2 DATE BET 1898 AND 1901
2 PLAC Muszyna, Polska
3 MAP
4 LATI N49.35
4 LONG E20.90
2 SOUR @S1@
1 RESI
2 DATE FROM 1920 TO 1934
2 PLAC Żegiestów, Polska
1 RESI
2 DATE AFT 1940
1 _CUSTOM detail""").replace("0 TRLR", """1 MARR Y
0 @S1@ SOUR
1 TITL Parish register
0 TRLR""")
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "coverage.ged"
            gedcom.write_text(text, encoding="utf-8")
            coverage = build_data(gedcom)["coverage"]
        self.assertEqual(coverage["without_parents"], 2)
        self.assertEqual(coverage["years"], [1898, 1940])
        source, = coverage["sources"]
        groups = {group["title"]: group for group in source["groups"]}

        def row(group, label):
            return next(item for item in groups[group]["rows"] if item["label"] == label)

        self.assertEqual(row("People", "Birth date")["values"], {0: "BET 1898 AND 1901", 1: "ABT 1930"})
        self.assertEqual(len(row("Places", "Birth place")["eligible"]), 2)
        self.assertEqual(list(row("Places", "Birth place")["values"].values()), ["Muszyna, Polska"])
        self.assertEqual(len(row("Places", "Residence place")["eligible"]), 2)
        self.assertEqual(len(row("Other fields in this export · people", "Residence entries")["values"]), 1)
        self.assertIn(0, row("Other fields in this export · people", "_CUSTOM")["values"])
        self.assertEqual(list(row("Places", "Coordinates")["values"].values()), ["N49.35, E20.90"])
        self.assertEqual(row("Places", "Marriage place")["values"], {})
        self.assertEqual(len(row("Places", "Marriage place")["eligible"]), 1)
        self.assertEqual(row("Evidence · People", "Source citations")["values"], {})
        self.assertEqual(len(row("Evidence · Event entries", "Source citations")["values"]), 1)

    def test_gedcom_cli_builds_profile_from_file(self):
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "tree.ged"
            output = Path(directory) / "profile.html"
            gedcom.write_text(GEDCOM, encoding="utf-8")
            command = [sys.executable, "-m", "scripts.build_family_profile", "--gedcom", str(gedcom)]
            subprocess.run([*command, "--output", str(output)], check=True, capture_output=True)
            html = output.read_text(encoding="utf-8")
            data = json.loads(html.split("\nconst data=", 1)[1].split(";\n", 1)[0])
            self.assertEqual(data["gedcom"], "tree.ged")
            self.assertEqual(
                [(p["first"], p["group"], p["birth"], p["generation"]) for p in data["people"]],
                [("Jan", "Żak", 1900, 1), ("Anna", "Żak", None, 2), ("Maria", "Rams", None, 0)],
            )
            self.assertEqual(data["families"], [
                {"id": 1, "parents": [1], "children": [2], "role": None, "reference": "@F9@"},
            ])
            self.assertEqual(data["segments"], [])
            graph_html = json.loads(html.split('id="graph-document" type="application/json">', 1)[1]
                                    .split("</script>", 1)[0])
            graph = json.loads(graph_html.split("const DATA = ", 1)[1].split(";\n", 1)[0])
            self.assertEqual(graph["sourceName"], "tree.ged")
            self.assertTrue(graph["sharedProfile"])
            self.assertEqual(graph["people"], [{"id": "1"}, {"id": "2"}, {"id": "3"}])
            self.assertEqual([person["reference"] for person in data["people"]], ["@P1@", "@P2@", "@P3@"])
            self.assertEqual(graph["families"], [
                {"id": "1", "hasFather": False, "hasMother": True, "generation": "1"},
            ])
            self.assertEqual(gedcom.read_text(encoding="utf-8"), GEDCOM)

            gedcom.write_text(GEDCOM.replace("1 CHIL @P2@", "1 CHIL @missing@"), encoding="utf-8")
            result = subprocess.run([*command, "--output", str(output)], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unknown person reference", result.stderr)
            self.assertEqual(output.read_text(encoding="utf-8"), html)

    def test_gedcom_cli_merges_persistent_ids_and_retains_alternative_records(self):
        first = GEDCOM.replace("1 NAME Jan /Żak/", "1 NAME Jan /Żak/\n1 _FSFTID ABCD-123")
        first = first.replace("1 NAME Anna /Żak/", "1 NAME Anna /Żak/\n1 _UID child-uid")
        second = """0 HEAD
1 CHAR UTF-8
0 @OTHER@ INDI
1 NAME John /Żak/
1 _FSFTID ABCD-123
1 BIRT
2 DATE 1901
0 @P4@ INDI
1 NAME Anna /Żak/
1 UID child-uid
0 @P3@ INDI
1 NAME Maria /Rams/
0 @F9@ FAM
1 WIFE @OTHER@
1 CHIL @P4@
0 @F10@ FAM
1 WIFE @P3@
1 CHIL @P4@
0 TRLR
"""
        with TemporaryDirectory() as directory:
            first_path = Path(directory) / "first.ged"
            second_path = Path(directory) / "second.ged"
            output = Path(directory) / "merged.html"
            first_path.write_text(first, encoding="utf-8")
            second_path.write_text(second, encoding="utf-8")
            command = [sys.executable, "-m", "scripts.build_family_profile",
                       "--gedcom", str(first_path), str(second_path)]
            subprocess.run([*command, "--output", str(output)], check=True, capture_output=True)
            html = output.read_text(encoding="utf-8")
            data = json.loads(html.split("\nconst data=", 1)[1].split(";\n", 1)[0])
            self.assertEqual(data["gedcom"], "first.ged, second.ged")
            original, additional = data["extractions"]
            self.assertEqual(original["key"], build_data(first_path)["extractions"][0]["key"])
            self.assertEqual(original["people"], [1, 2, 3])
            self.assertEqual(additional["people"], [1, 2, 4])
            self.assertEqual(original["families"], [{"parents": [1], "children": [2]}])
            self.assertEqual(additional["families"][1], {"parents": [4], "children": [2]})
            self.assertEqual(len(data["people"]), 4)
            self.assertEqual(data["coverage"]["without_parents"], 3)
            self.assertEqual(data["coverage"]["years"], [1900, 1930])
            self.assertEqual([source["label"] for source in data["coverage"]["sources"]],
                             ["first.ged", "second.ged"])
            for source in data["coverage"]["sources"]:
                people = next(group for group in source["groups"] if group["title"] == "People")
                self.assertEqual(people["records"][0]["person_ids"], [1])
                family = next(group for group in source["groups"] if group["title"] == "Families")
                self.assertEqual(family["records"][0]["person_ids"], [1, 2])
            jan = data["people"][0]
            self.assertIsNone(jan["birth"])
            self.assertEqual(jan["familysearch_url"],
                             "https://www.familysearch.org/tree/person/details/ABCD-123")
            self.assertIn("Recorded names: Jan Żak; John Żak", jan["merge_note"])
            self.assertIn("Conflicting birth years: 1900, 1901", jan["merge_note"])
            self.assertEqual([family["reference"] for family in data["families"]],
                             ["first.ged @F9@; second.ged @F9@", "second.ged @F10@"])
            self.assertEqual([family["children"] for family in data["families"]], [[2], [2]])
            self.assertNotEqual(data["families"][0]["parents"], data["families"][1]["parents"])
            graph_html = json.loads(html.split('id="graph-document" type="application/json">', 1)[1]
                                    .split("</script>", 1)[0])
            graph = json.loads(graph_html.split("const DATA = ", 1)[1].split(";\n", 1)[0])
            self.assertEqual(len(graph["people"]), 4)
            self.assertEqual(jan["reference"], "first.ged @P1@; second.ged @OTHER@")
            self.assertEqual(graph["people"][0]["note"], jan["merge_note"])
            self.assertEqual(graph["families"][1]["hasMother"], True)

            result = subprocess.run([*command, "--output", str(second_path)],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("must differ from every input", result.stderr)
            self.assertEqual(second_path.read_text(encoding="utf-8"), second)

    def test_familysearch_links_require_an_unambiguous_id(self):
        records = {
            "Linked": {"kwcw-fpf"},
            "Missing": set(),
            "Conflicting": {"K8LL-TGB", "L4Q7-6NY"},
            "Repeated": {"K8LL-TGB"},
            "Malformed": {"../other"},
        }
        with TemporaryDirectory() as directory:
            gedcom = Path(directory) / "people.ged"
            lines = ["0 HEAD", "1 CHAR UTF-8"]
            for index, (name, identifiers) in enumerate(records.items(), 1):
                lines.extend([f"0 @P{index}@ INDI", f"1 NAME {name} /Example/"])
                lines.extend(f"1 _FSFTID {identifier}" for identifier in sorted(identifiers))
            gedcom.write_text("\n".join([*lines, "0 TRLR", ""]), encoding="utf-8")
            people = {p["first"]: p for p in build_data(gedcom)["people"]}

        self.assertEqual(people["Linked"]["familysearch_url"],
                         "https://www.familysearch.org/tree/person/details/KWCW-FPF")
        for name, status in {
            "Missing": "No FamilySearch ID recorded",
            "Conflicting": "Conflicting FamilySearch IDs",
            "Repeated": "Conflicting FamilySearch IDs",
            "Malformed": "Invalid FamilySearch ID",
        }.items():
            with self.subTest(name=name):
                self.assertNotIn("familysearch_url", people[name])
                self.assertEqual(people[name]["familysearch_status"], status)

    def test_payload_covers_every_person_exactly_once(self):
        data = build_data()
        registry_ids = {p["id"] for p in load_people()}
        self.assertEqual({p["id"] for p in data["people"]}, registry_ids)
        for p in data["people"]:
            self.assertTrue(
                p["segment"] is None or 0 <= p["segment"] < len(data["segments"]),
                f"segment out of range for person {p['id']}")
        self.assertEqual(len(data["families"]), 88)
        self.assertTrue(all("role" in f for f in data["families"]))

    def test_payload_totals_are_consistent(self):
        data = build_data()
        main_members = sum(s["members"] for s in data["segments"])
        self.assertEqual(main_members, data["stats"]["main_line_people"])
        self.assertEqual(main_members,
                         sum(1 for p in data["people"] if p["segment"] is not None))
        self.assertEqual(sum(p["generation"] == 0 for p in data["people"]),
                         data["gaps"]["unaligned"])
        self.assertEqual(sum(p["birth"] is None for p in data["people"]),
                         data["gaps"]["undated"])
        self.assertEqual(sum(p["birth"] is not None for p in data["people"]),
                         data["stats"]["dated"])

    def test_render_is_safe_and_complete(self):
        payload = json.dumps(build_data(), ensure_ascii=False).replace("<", "\\u003c")
        graph = render_graph_html({"people": [], "families": [], "evidence": [], "sources": []},
                                  embedded=True, source_name="</script>.ged")
        html = render_html(payload, graph)
        self.assertNotIn("__PROFILE_DATA__", html)
        self.assertNotIn("__PROFILE_GRAPH__", html)
        self.assertNotIn("__GENERATION_LAYERS_JS__", html)
        self.assertNotIn("__PROFILE_COVERAGE_JS__", html)
        self.assertNotIn("__PROFILE_ANALYTICS_JS__", html)
        self.assertIn('aria-controls="graph-panel"', html)
        self.assertIn('aria-controls="layers-panel"', html)
        self.assertEqual(html.count("</script>"), 3)
        embedded = html.split("\nconst data=", 1)[1].split(";\n", 1)[0]
        self.assertNotIn("<", embedded)
        self.assertEqual(len(json.loads(embedded)["people"]), len(load_people()))
        self.assertNotIn("desktop-profile", html)
        desktop_html = render_html(payload, graph, desktop=True)
        self.assertIn('<body class="desktop-profile">', desktop_html)
        self.assertIn(".desktop-profile .graph-frame", desktop_html)
        self.assertEqual(html.split("\nconst data=", 1)[1], desktop_html.split("\nconst data=", 1)[1])

    def test_template_has_all_lenses(self):
        template = TEMPLATE.read_text(encoding="utf-8")
        self.assertNotIn('id="ribbon"', template)
        self.assertNotIn('Recorded birth years, by decade', template)
        for marker in ('id="genbars"', 'id="gaps"', 'id="matrix"',
                       'id="heat-key"', 'main-line segments',
                       'id="lens3"', 'id="lens4"', 'id="focusbar"',
                       'function applyFocus()',
                       'id="analytics-panel"', 'id="names-panel"'):
            self.assertIn(marker, template)

    def test_family_with_only_children_still_connects_siblings(self):
        placements = generation_layout(
            [person(i) for i in range(1, 4)],
            [(None, None, [2, 3], None)],
            include_component_generation=True,
        )
        self.assertEqual(
            [(placements[i]["component"], placements[i]["generation"]) for i in (1, 2, 3)],
            [(1, 0), (2, 1), (2, 1)],
        )
        self.assertEqual([placements[i]["component_generation"] for i in (1, 2, 3)], [1, 1, 1])


if __name__ == "__main__":
    unittest.main()
