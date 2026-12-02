"""Regression checks for configuration-only imports and observation selection."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import regional_datasets as datasets


class RegionalDatasetTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / "datasets").mkdir()
        root_patch = patch.object(datasets, "ROOT", self.root)
        root_patch.start()
        self.addCleanup(root_patch.stop)
        self.config = {
            "id": "sample", "kind": "regional-observations", "title": "测试数据",
            "adapter": "json", "input": "rows.json", "level": "county",
            "scopes": {"all": "全辖", "local": "本级"},
            "statusPriority": ["final", "draft"], "statusLabels": {"final": "决算", "draft": "初报"},
            "indicators": [{"field": f, "name": f, "unit": "万元", "breaks": [1, 2, 3, 4]}
                           for f in ["income", "spending"]]
        }
        self.sources = {s: {"title": s, "publisher": "发布方", "url": "https://example.org/" + s}
                        for s in "abc"}
        base = {"code": 100001, "year": 2024, "scope": "all", "status": "final", "locator": "表1"}
        self.rows = [
            dict(base, source="a", income=0, spending=12),
            dict(base, source="b", income=0, spending=13),
            dict(base, source="c", income=7, status="draft"),
            dict(base, source="a", income=1, scope="local"),
            dict(base, source="a", income=2, year=2025),
        ]

    def build(self):
        (self.root / "datasets/registry.json").write_text(json.dumps({"version": 1, "datasets": [self.config]}))
        (self.root / "rows.json").write_text(json.dumps({"sources": self.sources, "rows": self.rows}))
        (self.root / "catalog.json").write_text('{"items":[]}')
        data = {"regions": [{"id": 100001, "level": "county", "metrics": {}}], "economySources": {}}
        datasets.apply_registry(data, self.root)
        return data

    def test_config_only_two_metrics(self):
        import gzip
        data = self.build()
        region = data["regions"][0]
        key = "ds_sample_income_2024_all"
        self.assertEqual(region["metrics"], {
            key: 0, "ds_sample_income_2024_local": 1, "ds_sample_income_2025_all": 2})
        self.assertEqual(data["economySources"][region["localSources"][key]]["name"], "a")
        archive = self.root / "datasets/sample.json.gz"
        original = archive.read_bytes()
        report = json.loads(gzip.decompress(original))
        self.assertEqual(report["rows"], self.rows)
        self.assertEqual(report["conflicts"], [[100001, "ds_sample_spending_2024_all", ["a", "b"]]])
        self.assertEqual(self.build(), data)
        self.assertEqual(archive.read_bytes(), original)

    def test_stable_table_ids_and_removed_values(self):
        import gzip
        from regional_table import compile_table, save_table

        config = {
            "id": "sample", "title": "县域统计", "topicLabel": "县域统计", "topicId": "county2024",
            "theme": {"colors": [], "icon": "chart"}, "year": 2024, "level": "county",
            "input": "table.gz", "asset": "sample.bin", "defaultScope": 100000,
            "defaultIndicator": "oldIncome", "note": "{count} 个省", "catalogScope": "{covered}",
            "indicators": [{"field": "revisedColumn", "publicId": "oldIncome", "breaks": [1, 2, 3, 4]}],
        }
        table = {"columns": [{"key": "revisedColumn", "year": 2024, "name": "收入", "unit": "元"}],
                 "rows": {"100001": {"revisedColumn": 0}}, "scopeSources": {"100000": {}}}
        archive = {"table": table, "sourceRefs": {"100001": {"revisedColumn": "s"}},
                   "sources": {"s": {"url": "https://example.org", "owner": "发布方", "name": "表1"}}}
        regions = {code: {"id": code, "level": "county", "metrics": {"oldIncome": 10},
                          "localSources": {"oldIncome": "stale"}} for code in [100001, 100002]}
        definitions, artifacts = {}, {}
        def compile_input():
            save_table(self.root / "table.gz", archive)
            compile_table(config, self.root, regions, {}, {"items": [{"asset": "sample.bin"}]},
                          {}, definitions, {}, artifacts)
        compile_input()
        self.assertEqual(regions[100001]["metrics"], {"oldIncome": 0})
        self.assertEqual(regions[100001]["localSources"], {"oldIncome": "s"})
        self.assertEqual(regions[100002]["metrics"], {})
        self.assertEqual(regions[100002]["localSources"], {})
        published = json.loads(gzip.decompress(artifacts["sample.bin"]))["county2024"]
        self.assertEqual(published["rows"]["100001"], {"oldIncome": 0})
        self.assertEqual(published["columns"][0]["key"], "oldIncome")
        with self.assertRaisesRegex(ValueError, "duplicate indicator IDs"):
            compile_input()
        definitions.clear()
        archive["sourceRefs"]["100001"].clear()
        with self.assertRaisesRegex(ValueError, "missing source"):
            compile_input()

    def test_region_metrics_snapshot_and_level_rules(self):
        from region_metrics import compile_region_metrics
        from regional_table import save_table

        config = {"id": "testMetrics", "schema": "definition.json", "input": "observations.gz"}
        rule = {"byLevel": {"province": ["survey"], "city": {"fallback": "survey"}, "county": {}}}
        schema = {
            "groups": {"people": {"name": "人口", "icon": "users", "colors": ["#abcdef"] * 5}},
            "sources": {"survey": {"name": "调查表", "owner": "调查机构", "url": "https://example.org/table"}},
            "indicators": [{"id": "population", "field": "pop", "name": "人口", "unit": "人",
                            "note": "沿用原表", "group": "people", "breaks": [10, 20, 30, 40],
                            "period": {"province": "2024", "city": "2023", "county": "2022"},
                            "sourceRule": rule}]
        }
        (self.root / "definition.json").write_text(json.dumps(schema))
        rows = {"100001": {"values": {"pop": 0}, "sources": {"pop": "survey"}}}
        regions = {code: {"id": code, "metrics": {"pop": 5, "other": 1}, "localSources": {"pop": "old"}}
                   for code in [100001, "TW-10014"]}
        def compile_rows():
            save_table(self.root / "observations.gz", {"rows": rows, "sources": schema["sources"]})
            meta = {"groups": {}, "rows": [], "notes": {}, "sources": {}, "sourceRules": {}}
            compile_region_metrics(config, self.root, regions, {}, meta)
            return meta
        meta = compile_rows()
        self.assertEqual(meta["rows"][0][-1], "pop")
        self.assertEqual(meta["sourceRules"]["population"], rule)
        self.assertEqual(regions[100001]["metrics"], {"pop": 0, "other": 1})
        self.assertEqual(regions[100001]["localSources"], {"pop": "survey"})
        self.assertEqual(regions["TW-10014"]["metrics"], {"other": 1})
        self.assertEqual(regions["TW-10014"]["localSources"], {})
        self.assertEqual(compile_rows(), meta)
        rows["100001"]["sources"]["pop"] = "unknown"
        with self.assertRaisesRegex(ValueError, "Unresolved source"):
            compile_rows()

    def test_invalid_input(self):
        for changes in ({"code": 1}, {"income": "0"}, {"locator": ""}, {"status": "unknown"}):
            with self.subTest(changes=changes):
                previous = self.rows[0]
                self.rows[0] = dict(previous, **changes)
                with self.assertRaises(ValueError):
                    self.build()
                self.rows[0] = previous
        self.rows.append(self.rows[0])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.build()


if __name__ == "__main__":
    unittest.main()
