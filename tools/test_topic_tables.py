"""Verify map projection of a topic that also includes detail-only rows."""
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from topic_tables import apply_topic_tables


class TopicTablesTest(unittest.TestCase):
    def test_zero_missing_source_and_detail_only_totals(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        dataset = {"provenance": "sources.json", "tables": {
            "sample": {"nonRegionalRows": ["100000"], "detailOnlyRows": {"subregions": ["110000"]}}
        }}
        bindings = {"sampleIndicatorRows": [["someMetric"]]}
        resources = {"sample": {"file": "sample.bin"}}
        sources = {s: {"name": s, "owner": "publisher", "url": f"https://example.org/{s}"} for s in ["base", "local"]}
        rules = {"someMetric": {"source": "base", "byRegion": {"110101": "local"}}}
        (root / "sources.json").write_text(json.dumps({"rules": rules, "sources": sources}))
        rows = {
            "100000": {"someMetric": 123}, "110000": {"someMetric": 12},
            "110101": {"someMetric": 0}, "110102": {"someMetric": None}
        }

        def apply():
            table = {"subregions": {"columns": [{"key": "someMetric"}], "rows": rows}}
            (root / "sample.bin").write_bytes(gzip.compress(json.dumps(table).encode()))
            data = {"regions": [
                {"id": c, "metrics": {"someMetric": 99}, "localSources": {"someMetric": "old"}}
                for c in (110000, 110101, 110102)], "economySources": {}}
            apply_topic_tables(dataset, root, root, data, bindings, resources)
            return data

        province, county, missing = apply()["regions"]
        self.assertEqual(county["metrics"], {"someMetric": 0})
        self.assertEqual(county["localSources"], {"someMetric": "local"})
        self.assertEqual(province["metrics"], {})
        self.assertEqual(missing["localSources"], {})
        rows["unregistered"] = {"someMetric": 10}
        with self.assertRaisesRegex(ValueError, "Unknown thematic regions"):
            apply()


if __name__ == "__main__":
    unittest.main()
