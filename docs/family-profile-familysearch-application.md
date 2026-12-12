# Family Profile · FamilySearch API application brief

Prepared December 2, 2026. Draft for applicant review.

## What the product offers

**Family Profile helps genealogists go from a pattern in a family branch to the people whose records explain it.** Pick a generation, surname, or set of descendants, see which dates and relationships are recorded, and inspect the people behind each count. The proposed FamilySearch connection would let the researcher check a selected person against the current shared tree and follow up there with evidence.

FamilySearch already shows ancestors by generation, colors a fan chart by source coverage, and assesses data quality on individual profiles. Family Profile adds a way to ask a question across a group and keep the same people selected as the researcher moves between a distribution, a roster, and family relationships. A blank date in an extract is a reason to check the current profile. It is insufficient evidence that the shared tree needs a correction. [FamilySearch fan chart](https://www.familysearch.org/en/blog/genealogy-fan-chart) · [Profile data quality](https://www.familysearch.org/en/blog/data-quality-score)

**Working today.** The local application reads project registries or one or more GEDCOM exports. Its nine charts include recorded births by decade, family sizes, parent ages at a child’s birth, and ages at death estimated from year pairs. Users can intersect or subtract selections, search by FamilySearch ID, and export selected local records. Overlapping files can link people by unambiguous identifiers while preserving conflicting recorded years and different family accounts. The repository’s separate RootsMagic workflow produces a GEDCOM. Family Profile itself has no direct FamilySearch API connection. [Repository guide](../README.md#family-profile) · [Analytics implementation](../scripts/templates/family_profile_analytics.js)

**Reviewer demonstration.** In the [working example](../artifacts/family-profile-application/illustrative-profile.html), open **Analytics**, select the **1860s** bar in recorded births, then open **People**. Three fictional siblings appear. Ada and Noel have recorded death years. Iris has a blank. Any age-at-death comparison for that group represents two of the three. The proposed next click would compare a linked person's local facts and source references with FamilySearch. The example uses invented people and contains no live identifiers. [Demo GEDCOM](examples/Illustrative-family.ged)

To regenerate the example from the repository root, run `uv run python -m scripts.build_family_profile --gedcom docs/examples/Illustrative-family.ged --output artifacts/family-profile-application/illustrative-profile.html`.

## Where the partner catalog overlaps

These products are listed in the gallery. The comparison uses their published descriptions. The final column identifies what Family Profile would have to demonstrate to earn a place alongside them. [FamilySearch Solutions Gallery](https://www.familysearch.org/en/innovate/solutions-gallery/)

| Catalog product | What a researcher can already do | Case Family Profile should demonstrate |
| --- | --- | --- |
| MacFamilyTree | Explore a 3D tree and calculate statistics such as age at death and surname frequency. [Vendor’s visualization guide](https://www.syniumsoftware.com/macfamilytree/visualize) | Closest overlap in analytics. Take one surname within one branch and show exactly who contributes to a result and who lacks dates. |
| Puzzilla | Explore descendants, spot incomplete lines, and open a person in Family Tree. It offers free and premium services. [Puzzilla](https://puzzilla.org/) | Closest overlap in finding research opportunities. Quantify a pattern across relatives, then identify the people worth checking. |
| TreeFind | Search a line for cleanup and identify changes such as merges, additions, and removals. [Gallery listing](https://www.familysearch.org/en/innovate/solutions-gallery/#:~:text=TreeFind) | Start with a question about a group, such as which generation has poorly documented dates, and narrow it to named people. |
| RootsMagic | Import a FamilySearch tree, match people, compare facts and relatives, and transfer citations. It can already supply the GEDCOM used by Family Profile. [RootsMagic integration](https://www.rootsmagic.com/familysearch/) | A person comparison alone duplicates established work. The reason to open it here is the finding that surfaced that person within a group. |
| TreeViz | Explore trees and maps, edit relationships, and export tree data and documents. [TreeViz](https://treeviz.com/) · [Gallery listing](https://www.familysearch.org/en/innovate/solutions-gallery/#:~:text=TreeViz) | Demonstrate how a selected chart bar becomes an inspectable roster, including people excluded from a measure because evidence is missing. |

## Draft responses to the provider application

Use the numbered entries below in the live form. Questions 7, 8, and 12–15 allow 300 characters each. The local paid application, read-only first release, and society outreach are proposed choices for the applicant to confirm. [Official application](https://forms.office.com/r/EstYaQAZSm) · [Developer portal](https://developers.familysearch.org/)

| Field | Applicant entry |
| --- | --- |
| 1. Full name | [Authorized applicant’s first and last name] |
| 2. Email | [Monitored business email] |
| 3. Organization | [Legal organization name] |
| 4. Phone | [Number including country and area code] |
| 5. Residence | [Country and state or province] |
| 6. Product website | [Current or planned product URL controlled by the applicant] |

**7. Planned solution**

Family Profile lets genealogists select a branch or generation and inspect the people behind its statistics. Our GEDCOM viewer links charts, coverage, and names. We seek beta access to compare a selected deceased person's facts, close relatives, and citations with the current Family Tree.

**8. Difference from FamilySearch and existing tools**

FamilySearch flags issues on a profile. Puzzilla shows gaps in descendant lines. MacFamilyTree charts family statistics. Family Profile keeps a chosen group selected across charts and names, so researchers can see whose records support a pattern and whose missing dates deserve a closer look.

**9. Data the application will add**

Select **Other** and enter the following.

Read-only first release. The app will direct researchers to the relevant Family Tree profile, where they can verify evidence and personally attach a source or correct a fact. Direct submissions through the API are outside this request.

**10. Estimated annual contribution volume**

Select **None of the Above**. Direct API contributions in the proposed release are zero. Annual new users and researcher-made contributions have yet to be measured.

**11–12. External collections**

Select **Don't know** for question 11 on current evidence. Leave question 12 blank. The presence of family charts and photographs in this project does not establish rights to offer a collection or that it is unavailable on FamilySearch. If the applicant can verify a qualifying collection, identify its provider, scope, and access rights and follow the form’s separate archives application instruction.

**13. Resources needed**

We request a beta app key, user-authorized Family Tree reads, and guidance on read compatibility. We will handle software development and user support. We need to validate sign-in, person and source lookups, merged IDs, throttling, and session cleanup before seeking production review.

**14. Marketing strategy**

We plan to sell the analysis software to family historians. We would recruit a pilot through genealogy societies and educators, demonstrate one branch-review task in workshops, and track trial use, returns to Family Tree, and participant-reported source additions before expanding.

**15. Additional comments**

Version one runs locally on GEDCOM files. We seek access for user-initiated lookups of deceased people. We propose session-only handling of live results. We would welcome review of the demo, permitted commercial use, and the route to read compatibility.

## Scope of the requested access

The first paid release would charge for the analysis software. Its local charts would work on an independently supplied GEDCOM. When a user chooses a deceased person with an unambiguous FamilySearch ID, a local companion would handle OAuth through FamilySearch, read that person and permitted deceased close relatives, and retrieve attached source references on demand. The comparison would show retrieval time and link to the FamilySearch profile. An unavailable record or a throttled request would leave the local selection intact. A researcher can then see whether the current shared tree already resolves a gap in the earlier export. [Product roadmap](family-profile-plan.md) · [Read Person](https://developers.familysearch.org/main/reference/readperson) · [Read Person Sources](https://developers.familysearch.org/main/reference/readpersonsources)

Keep tokens and live results out of generated HTML, CSV, GEDCOM, logs, and browser history. Clear session data at sign-out or expiry. Use documented endpoints and honor throttling. The initial request covers neither background tree harvesting nor record-image searches. If a later release should build a chart directly from a user-selected online branch, propose bounded generation depth and request volume to FamilySearch for review before expanding. Confirm the paid model and any persistent use or export of API content under the applicable production agreement. [Compatibility checklist](https://developers.familysearch.org/main/docs/compatibility-checklist) · [Developer license, §§2–3](https://edge.fscdn.org/assets/img/documents/APILicense-f8396b486f6350ffa39e4eeaefdefe6b.pdf)

## Acceptance outlook

| Decision | Assessment on the evidence available |
| --- | --- |
| Initial provider application and beta key | **Low today.** The working viewer demonstrates engineering ability and the interactive analysis fits a stated priority. The form expressly limits access to organizations with development experience and an application marketing history. The materials reviewed establish neither an eligible applicant nor that marketing history. The project’s family-specific origin and read-only scope create further hurdles. [Application](https://forms.office.com/r/EstYaQAZSm) · [Approval considerations](https://developers.familysearch.org/main/docs/app-approval-considerations) |
| Beta after documenting eligibility and a pilot | **Plausible, still uncertain.** A registered applicant with a record of marketing software, a product URL, a short demo, and pilot evidence that researchers follow findings back to Family Tree would make a substantially stronger case. The form favors reach in the tens of thousands. A small pilot can demonstrate usefulness, while prior distribution figures or credible channel commitments must support the case for scale. [Application](https://forms.office.com/r/EstYaQAZSm) |
| Production access and gallery listing | **Premature.** Beta approval is a separate decision. Production requires business agreements, a security assessment, a demonstrated integration, and read-compatibility review. FamilySearch also assesses the organization’s ability to market and support the product. These are qualitative judgments against published criteria. [Getting started](https://developers.familysearch.org/main/docs/getting-started) · [Compatibility review](https://developers.familysearch.org/main/docs/compatibility-review-process) |

**Decision before filing.** Identify who will own and support the product. Supply a prior software launch, its distribution channel, and actual reach. If that history exists at a partner organization, describe the partner’s genuine role. If it does not yet exist, use the GEDCOM edition to establish it. Measure how often a participant opened the relevant profile and how often the participant subsequently confirmed adding a source or correcting a fact. A click alone establishes only the first.

**Disclosure to complete.** AI assisted in preparing this application and its fictional demo input. The proposed genealogy calculations are deterministic. Verify whether AI also helped create any part of the product and document the actual tools and uses. FamilySearch requires advance and end-user disclosure for AI-created solution components and prohibits supplying FamilySearch content to AI systems. Request its disclosure addendum if applicable. [FamilySearch AI guidance](https://developers.familysearch.org/main/docs/compatibility-review-process#artificial-inteligence-ai-recommended-practices)
