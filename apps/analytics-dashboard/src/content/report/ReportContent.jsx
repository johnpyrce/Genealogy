import React from "react";

import {
  DataComponent,
  DataTable,
  EvidenceChart,
  MetricCard,
  ReportSection,
  RichNarrative,
  useDataApp,
} from "../../data-app-public.jsx";

const chartColors = { people: "var(--chart-1)", value: "var(--chart-2)", evidenceRecords: "var(--chart-3)" };

function EvidenceTable({ id, title, queryId, rows, columns, searchable = false, description }) {
  return <DataComponent id={id} title={title} queryId={queryId} kind="table"
    displayRows={rows} sourceRows={rows} description={description}>
    <DataTable rows={rows} columns={columns} searchable={searchable} compactNumbers={false} label={title} />
  </DataComponent>;
}

export function ReportContent() {
  const { reviewedRows, visible, canEdit, mode, snapshot, appTitle, setAppTitle } = useDataApp();
  const websiteEmbed = new URLSearchParams(globalThis.location?.search).get("embed") === "1";
  const heading = websiteEmbed ? snapshot.title : appTitle;
  const canEditHeading = !websiteEmbed && canEdit && mode === "edit";
  const summaryRows = reviewedRows("summary");
  const [summary] = summaryRows;
  const surnameRows = reviewedRows("distinct_surnames");
  const [surnameCount] = surnameRows;
  const completeness = reviewedRows("completeness");
  const completenessHeatmap = reviewedRows("completeness_heatmap");
  const familyStructure = reviewedRows("family_structure");
  const familySizes = reviewedRows("family_size_distribution");
  const childBirthSpans = reviewedRows("child_birth_span_distribution");
  const parentAges = reviewedRows("parent_age_distribution");
  const oldestParentAges = reviewedRows("oldest_parent_ages");
  const partnerAgeGaps = reviewedRows("partner_age_gap_distribution");
  const topFounders = reviewedRows("top_founders");
  const longevity = reviewedRows("longevity_distribution");
  const temporal = reviewedRows("temporal");
  const familyNames = reviewedRows("names_and_identity");
  const firstNames = reviewedRows("top_first_names");
  const oldestPeople = reviewedRows("oldest_people");
  const oldestFather = oldestParentAges.find((row) => row.parentRole === "Father");
  const oldestMothers = oldestParentAges.filter((row) => row.parentRole === "Mother");
  const oldestMotherText = oldestMothers.map((row) =>
    `**${row.parent}** (${row.age} at ${row.child}'s recorded ${row.childBirthYear} birth)`,
  ).join(" and ");
  const oldestParentAgeNote = [
    oldestFather && `Among dated parent-child links, the oldest recorded father was **${oldestFather.parent}**, at **${oldestFather.age}** when ${oldestFather.child} was born in ${oldestFather.childBirthYear}.`,
    oldestMotherText && `The oldest recorded mothers were ${oldestMotherText}.`,
    "These calculated ages use recorded birth years only and do not establish exact birth dates.",
  ].filter(Boolean).join(" ");

  return <article className="report-content" aria-label="Genealogy analytics report">
    <header className="report-hero">
      <p className="report-kicker">Our Polish Family History · Family statistics</p>
      <h1 data-data-app-title contentEditable={canEditHeading} suppressContentEditableWarning
        aria-label={canEditHeading ? "Edit report heading" : undefined}
        onBlur={canEditHeading ? (event) => setAppTitle(event.currentTarget.textContent.trim() || appTitle) : undefined}
        onKeyDown={canEditHeading ? (event) => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        } : undefined}>{heading}</h1>
    </header>

    {visible("analytics-summary") && <ReportSection id="analytics-summary" title="Executive summary" queryId="summary"
      sourceRows={summaryRows} showHeading={false} className="report-summary">
      <RichNarrative id="analytics-summary:body" className="report-summary-lead" label="Edit executive summary"
        value={`## What the sources tell us

- The collection records **${summary.people} people** in **${summary.families} family groups**, across up to **${summary.maximumGeneration} generations**.
- The information comes from **${summary.sourceCharts} source documents**, with ${summary.evidenceRecords} records describing the evidence for family relationships.
- Some dates and relationships are missing or uncertain. A missing entry means the information has not been recorded here; it does not mean the person or relationship did not exist.`} />
    </ReportSection>}

    <div className="report-facts" aria-label="Key genealogy analytics">
      {visible("metric-people") && <MetricCard id="metric-people" title="People" queryId="summary" sourceRows={summaryRows}
        value={String(summary.people)} description={`${summary.families} recorded family groups.`} />}
      {visible("metric-generation") && <MetricCard id="metric-generation" title="Generations" queryId="summary" sourceRows={summaryRows}
        value={String(summary.maximumGeneration)} description="The longest recorded line of parents and children, counting both endpoints." />}
      {visible("metric-families") && <MetricCard id="metric-families" title="Families" queryId="summary" sourceRows={summaryRows}
        value={String(summary.families)} description="Recorded family or household records." />}
      {visible("metric-surnames") && <MetricCard id="metric-surnames" title="Surnames" queryId="distinct_surnames" sourceRows={surnameRows}
        value={String(surnameCount.surnames)} description="Distinct recorded surnames, excluding blanks. Different spellings and male/female forms count separately." />}
      {visible("metric-sources") && <MetricCard id="metric-sources" title="Source documents" queryId="summary" sourceRows={summaryRows}
        value={String(summary.sourceCharts)} description={`${summary.evidenceRecords} relationship-evidence records.`} />}
    </div>

    <section className="report-section">
      <RichNarrative id="completeness:body" className="report-analysis"
        value="## Birth and death dates are often missing\n\nThe chart shows how often each type of information is recorded. Most percentages refer to all people in the collection; family evidence refers to all family groups." />
      <EvidenceChart id="completeness-chart" queryId="completeness" title="Coverage by field" rows={completeness} sourceRows={completeness} height={390}
        spec={{ type: "horizontalBar", x: "field", y: "coverage_pct", colors: chartColors, valueDecimals: 1, xLabel: "Percent covered" }} />
      <EvidenceChart id="completeness-heatmap" queryId="completeness_heatmap" title="Completeness by family-name group and generation" rows={completenessHeatmap} sourceRows={completenessHeatmap} height={460}
        spec={{ type: "heatmap", x: "generation", y: "completenessPct", series: "familyName", categoryOrder: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], colorDomain: [0, 100], missingValues: "gap", showValues: true, valueDecimals: 1, xLabel: "Generation", yLabel: "Family-name group", tooltipFields: [{ field: "people", label: "People" }, { field: "birthKnown", label: "Birth years recorded" }, { field: "deathKnown", label: "Death years recorded" }, { field: "parentKnown", label: "People with parent link" }] }} />
      <RichNarrative id="completeness:heatmap-note" className="report-analysis"
        value="The heat map shows the eight largest represented family-name groups. Each cell is the mean availability of a birth year, death year, and at least one recorded parent link. Blank cells have no people in that documented branch-generation combination; they are not zero completeness." />
    </section>

    <section className="report-section">
      <RichNarrative id="family:body" className="report-analysis"
        value="## Recorded family structure is useful but incomplete\n\nChildren and partnerships reflect what is documented in the registries. A blank relationship field does not establish that the historical relationship was absent." />
      <EvidenceTable id="family-structure-table" queryId="family_structure" title="Recorded family structure" rows={familyStructure}
        columns={[{ field: "measure", label: "Measure" }, { field: "value", label: "Value" }]} />
      <EvidenceChart id="family-size-chart" queryId="family_size_distribution" title="Distribution of recorded family sizes" rows={familySizes} sourceRows={familySizes} height={310}
        spec={{ type: "bar", x: "family_size", y: "families", colors: chartColors, valueDecimals: 0, distribution: true }} />
      <RichNarrative id="family-size:note" className="report-analysis"
        value="A family shown with one child may have had more children. Some charts name a spouse’s parents without listing that spouse’s siblings." />
      <div className="report-grid">
        <EvidenceChart id="child-birth-span-chart" queryId="child_birth_span_distribution" title="Child birth-year span within a family" rows={childBirthSpans} sourceRows={childBirthSpans} height={310}
          spec={{ type: "bar", x: "span_band", y: "families", colors: chartColors, valueDecimals: 0, distribution: true }} />
        <EvidenceChart id="partner-age-gap-chart" queryId="partner_age_gap_distribution" title="Recorded partner age gaps" rows={partnerAgeGaps} sourceRows={partnerAgeGaps} height={310}
          spec={{ type: "bar", x: "ageGapBand", y: "couples", colors: chartColors, valueDecimals: 0, distribution: true }} />
      </div>
      <EvidenceChart id="parent-age-chart" queryId="parent_age_distribution" title="Parent age at a child's recorded birth" rows={parentAges} sourceRows={parentAges} height={380}
        spec={{ type: "bar", x: "ageBand", y: "observations", series: "parentRole", colors: { Father: "var(--chart-1)", Mother: "var(--chart-2)" }, valueDecimals: 0, distribution: true, stackable: false, showLegend: true }} />
      <ReportSection id="parent-age-oldest-note" title="Oldest recorded parent ages" queryId="oldest_parent_ages"
        sourceRows={oldestParentAges} showHeading={false}>
        <RichNarrative id="parent-age:oldest-note" className="report-analysis" value={oldestParentAgeNote} />
      </ReportSection>
    </section>

    <section className="report-section">
      <RichNarrative id="founders:body" className="report-analysis"
        value="## Documented descent is concentrated in a small number of recorded roots\n\nA founder here means a person without a recorded parent link. Descendant counts follow documented parent–child paths only, so this is a view of the archive’s structure rather than a claim about historical founding families." />
      <EvidenceChart id="top-founders-chart" queryId="top_founders" title="Founders with the most documented descendants" rows={topFounders} sourceRows={topFounders} height={510}
        spec={{ type: "horizontalBar", x: "founder", y: "documentedDescendants", colors: chartColors, valueDecimals: 0, showValues: true, xLabel: "Documented descendants" }} />
    </section>

    <section className="report-section">
      <RichNarrative id="longevity:body" className="report-analysis"
        value="## Longevity measures cover only a small dated population\n\nAge at death is calculated only for people with both a recorded birth and death year. That population is small, so this chart describes the dated subset rather than the full genealogy." />
      <EvidenceChart id="longevity-chart" queryId="longevity_distribution" title="Distribution of recorded ages at death" rows={longevity} sourceRows={longevity} height={330}
        spec={{ type: "bar", x: "ageBand", y: "people", colors: chartColors, valueDecimals: 0, distribution: true }} />
    </section>

    <section className="report-section">
      <RichNarrative id="temporal:body" className="report-analysis"
        value="## Recorded births cluster in the early twentieth century\n\nOnly people with an explicit birth year are included. The distribution indicates documentation coverage over time, not the complete historical population." />
      <EvidenceChart id="temporal-chart" queryId="temporal" title="People with recorded births by decade" rows={temporal} sourceRows={temporal} height={340}
        spec={{ type: "bar", x: "decade", y: "people", colors: chartColors, valueDecimals: 0, xTickStride: 4 }} />
    </section>

    <section className="report-section">
      <RichNarrative id="names:body" className="report-analysis"
        value="## Gościński is the largest surname group in the collection\n\nThe chart shows the fifteen largest surname groups. Related male and female forms are grouped together where the collection identifies them as the same family name." />
      <EvidenceChart id="family-name-chart" queryId="names_and_identity" title="Largest family-name groups" rows={familyNames.slice(0, 15)} sourceRows={familyNames} height={460}
        spec={{ type: "horizontalBar", x: "familyName", y: "people", colors: chartColors, valueDecimals: 0 }} />
    </section>

    <section className="report-section">
      <RichNarrative id="first-names:body" className="report-analysis"
        value="## The most common recorded first names\n\nThis ranking counts each person-registry entry once and preserves the names exactly as recorded." />
      <EvidenceChart id="first-name-chart" queryId="top_first_names" title="Top recorded first names" rows={firstNames} sourceRows={firstNames} height={360}
        spec={{ type: "horizontalBar", x: "firstName", y: "people", colors: chartColors, valueDecimals: 0 }} />
    </section>

    <section className="report-section">
      <RichNarrative id="oldest-people:body" className="report-analysis"
        value="## Earliest recorded births\n\nThis list contains the ten earliest recorded birth years. It excludes people without a recorded birth year; a recorded year may be approximate where noted." />
      <EvidenceTable id="oldest-people-table" queryId="oldest_people" title="Earliest recorded births" rows={oldestPeople}
        columns={[{ field: "person", label: "Person" }, { field: "birthYear", label: "Birth year" }, { field: "deathYear", label: "Death year" }, { field: "note", label: "Note" }]} />
      <RichNarrative id="oldest-people:comment" className="report-analysis"
        value={`The person with the earliest recorded birth year is named "Wawrzyniec". This Polish name is actually the Polish form of the Latin name "Laurentius", which is the root of the English names "Lawrence" and "Laurence". The Latin name derives from "laurus", meaning "laurel", the plant widely used in the ancient world as a symbol of victory and honor. The name was popular in the Christian world because a St. Lawrence in the 3rd century was widely venerated. The Polish form looks different from the Latin because it is a "calque": a word that is borrowed into another language not by importing the sound but by translating to native words. "Laurel" in Polish is "wawrzyn."`} />
    </section>
  </article>;
}
