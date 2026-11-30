# Family Profile development plan

The first release should let a researcher select a branch, see how long its members lived, inspect the people behind the result, and open their records on FamilySearch. Extend the selection shared by Analytics, People, and the relationship views so all four steps refer to the same people.

## Milestone 1 — Connect the extract to its source

- Carry an unambiguous FamilySearch person ID through to the roster and person details. Support searching and copying the ID. Add **Open in FamilySearch** wherever the user inspects a person. Opening the record in a new tab preserves the local selection.
- Identify the input file and, when a matching download manifest is available, its starting person, download date, and requested ancestor and descendant depths. Label missing relationships in terms of the extract. A missing parent near the download boundary may already be recorded online.
- Retain file-local references and alternate accounts across merges. Show ambiguous identities for review. For records without an ID, keep the local details usable.

Verify with a single export, overlapping exports, and registry data. Search by ID, follow a link, and return to the same cohort. Check missing IDs, conflicting IDs, and exports without a manifest.

## Milestone 2 — Calculate longevity for the selected cohort

Use the whole profile as the initial cohort. Recalculate when the researcher replaces, adds to, intersects, or subtracts from the selection. An empty intersection has zero members. Show the cohort size, the number eligible for each measure, and the contributing roster.

| Longevity measure | Calculation and presentation |
| --- | --- |
| Age at death | Preserve original date text and precision. For complete birth and death dates, calculate completed years at death, including age zero for infants. |
| Typical age and spread | Lead with median observed age at death. Include mean, middle 50%, range, and a selectable age distribution. Label the number of contributors beside the results. |
| Year-only dates | Offer a separate estimate with its own denominator. A birth in 1900 and death in 1980 imply 79–80 completed years. Identify any approximation used in the distribution or summary. |
| Incomplete evidence | Break down exclusions by reason. Preserve approximate dates, ambiguous ranges, conflicting accounts, and reversed dates for inspection. Distinguish recorded living status from an unknown death date. |
| Comparison | Compare the selection with people outside it. Show both denominators and birth-decade distributions. Allow the same birth-period filter on both groups. Describe the result as observed age at death among documented members. |

Verify birthday boundaries, same-year births and deaths, a one-person cohort, and a cohort with no eligible observations. The reviewed PyrceFamily export yielded 12 usable year pairs among 74 people under the existing calculation. Reconcile that baseline separately from the count with complete dates. Check that every selectable age band opens the people counted in it.

## Milestone 3 — Add overall cohort statistics and research follow-up

| Question | Measure and drill-down |
| --- | --- |
| Who is represented? | Unique people and families, surnames, generations, and birth decades. Count each family once if it includes any selected person. Retain an unknown category where appropriate. |
| Which relationships are documented? | People with zero, one, or two or more recorded parents. For family size, report recorded children per represented family and identify which families contribute. |
| What evidence is available? | Birth and death date coverage, birthplace coverage, common recorded places, and citation coverage. Give person-, family-, and event-level measures their own denominators. |
| What should I investigate? | Link missing dates, conflicting dates, and generation-placement conflicts to the affected records. For generation conflicts, identify the implicated families and offer a view relative to a chosen person. |

Verify the counts against the underlying person and family IDs. Test a surname intersected with a generation, two selected siblings in the same family, a disconnected branch, and clearing the selection. Check keyboard operation and roster drill-downs in the generated viewer.

## Milestone 4 — Compare a person with live FamilySearch data

Begin the FamilySearch application-access process during milestone 1. Add an optional connected mode using OAuth and a local companion service. Keep tokens outside the generated HTML. The existing standalone profile and direct person links can ship independently.

Add **Compare with FamilySearch** to person details. Fetch the selected person's current names, vital facts, close relatives, and source references on demand. Present the local snapshot beside the online account, with retrieval time and links. Surface successor IDs for merged people. Route intended local updates through the repository's existing preview and review workflow so the cohort remains reproducible from its input files.

Verify sign-in and sign-out in beta, an ordinary lookup, a merged ID, unavailable records, and throttling. Confirm that a failed lookup preserves the current selection and that a live read leaves the source registries and cohort statistics intact. Release production lookup after FamilySearch grants application access. [Getting started](https://developers.familysearch.org/main/docs/getting-started) · [OAuth authorization](https://developers.familysearch.org/main/docs/authorization-code-flow) · [Read Person](https://developers.familysearch.org/main/reference/readperson) · [Read Person Sources](https://developers.familysearch.org/main/reference/readpersonsources)

## First release checkpoint

Ship milestones 1 and 2 together. From a freshly generated profile, select a family branch, read its longevity summary and coverage, open an age band, inspect an individual's recorded dates, and follow their FamilySearch link. Repeat with a branch that has no usable date pairs. Both paths should tell the researcher what the extract supports and whose record to inspect next.
