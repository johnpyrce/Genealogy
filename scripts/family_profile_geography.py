"""Group recorded GEDCOM locations while preserving their original text."""
import unicodedata
from collections import defaultdict


COUNTRY_NAMES = {
    "poland": "Poland",
    "polska": "Poland",
    "united states of america": "United States",
    "united states": "United States",
    "usa": "United States",
    "u.s.a.": "United States",
    "u.s.": "United States",
}


def place_parts(raw: str) -> tuple[str, ...]:
    parts = [" ".join(part.split()) for part in unicodedata.normalize("NFC", raw).split(",")]
    parts = [part for part in parts if part]
    if parts:
        parts[-1] = COUNTRY_NAMES.get(parts[-1].casefold(), parts[-1])
    return tuple(parts)


def fits(shorter: tuple[str, ...], longer: tuple[str, ...]) -> bool:
    """Check whether a fuller entry supplies missing ancestors in order."""
    if len(shorter) < 2 or len(shorter) >= len(longer) or shorter[0] != longer[0]:
        return False
    ancestors = iter(longer[1:])
    return all(part in ancestors for part in shorter[1:])


def build_geography(sources: list[dict]) -> dict:
    observations = []
    labels = {}
    localities = defaultdict(set)
    for source_index, source in enumerate(sources):
        for event_index, event in enumerate(source.get("events", [])):
            for raw in event["locations"]:
                parts = place_parts(raw)
                if not parts:
                    continue
                key = tuple(part.casefold() for part in parts)
                hierarchy = tuple(reversed(key))
                for depth, part in enumerate(reversed(parts), 1):
                    labels.setdefault(hierarchy[:depth], part)
                localities[key[0]].add(key)
                observations.append((source_index, event_index, key, raw))

    canonical = {}
    for keys in localities.values():
        for key in keys:
            fuller = [other for other in keys if fits(key, other)]
            most_complete = [other for other in fuller if not any(fits(other, candidate) for candidate in fuller)]
            canonical[key] = most_complete[0] if len(most_complete) == 1 else key

    places = defaultdict(dict)
    source_places = [set() for _ in sources]
    for source_index, event_index, key, raw in observations:
        key = canonical[key]
        source_places[source_index].add(key)
        places[key].setdefault((source_index, event_index), []).append(raw)

    geographic_places = []
    for key in sorted(places, key=lambda key: key[::-1]):
        hierarchy = key[::-1]
        geographic_places.append({
            "path": [labels[hierarchy[:depth]] for depth in range(1, len(key) + 1)],
            "entries": [[source, event, names] for (source, event), names in places[key].items()],
        })
    return {
        "source_counts": [len(keys) for keys in source_places],
        "places": geographic_places,
    }
