"""Verify province projections and detail assets against edited copies of the published tables."""
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from province_series import compile_province_series
from regional_table import read_table, save_table


ROOT = Path(__file__).resolve().parents[1]


class ProvinceSeriesTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.datasets = json.loads((ROOT / "datasets/registry.json").read_bytes())["datasets"]
        atlas = read_table(ROOT / "dist/assets/regions.bin")
        self.regions = {r["id"]: r for r in atlas["regions"] if r["level"] == "province"}

    def build(self, name, edit):
        dataset = next(d for d in self.datasets if d["id"] == name).copy()
        table = read_table(ROOT / dataset["input"])
        edit(table)
        dataset["input"] = "source.gz"
        dataset["schema"] = str(ROOT / dataset["schema"])
        save_table(self.root / dataset["input"], table)
        metadata = {"rows": [], "groups": {}, "sources": {}, "notes": {}, "sourceRules": {}}
        artifacts, sources = {}, {}
        catalog = {"items": [{"asset": dataset["asset"]}]}
        compile_province_series(dataset, self.root, self.regions, sources, metadata, catalog, artifacts)
        return json.loads(gzip.decompress(artifacts[dataset["asset"]]))

    def test_energy_national_grid_and_province_remain_separate(self):
        def edit(d):
            d["pv"]["rows"]["110000"]["cumulativeTotal"] = 0
            d["pv"]["rows"]["100000"]["cumulativeTotal"] = 123456.7
            d["monitoring"]["gridAreas"]["innerMongoliaEast"]["windUtilization"]["2024"] = 95
        published = self.build("energy", edit)
        self.assertEqual(self.regions[110000]["metrics"]["pvTotal"], 0)
        self.assertEqual(self.regions[110000]["localSources"]["pvTotal"], "nea-pv")
        self.assertNotIn("energyWindUse", self.regions[150000]["metrics"])
        self.assertEqual(published["pv"]["rows"]["100000"]["cumulativeTotal"], 123456.7)
        self.assertEqual(published["monitoring"]["gridAreas"]["innerMongoliaEast"]["windUtilization"]["2024"], 95)

    def test_losses_update_missing_zero_and_audit(self):
        def edit(d):
            # Beijing originally reports null for drought and printed zero for floods.
            row = next(r for r in d["regions"] if r["id"] == 110000)
            row["values"][1:3] = [0, None]
            row["values"][-1] = 1.5
        published = self.build("impact", edit)
        region = self.regions[110000]
        self.assertEqual(region["metrics"]["impactDroughtCrop"], 0)
        self.assertNotIn("impactFloodLandslideCrop", region["metrics"])
        self.assertNotIn("impactFloodLandslideCrop", region["localSources"])
        comparison = published["validation"]["provinceRoundedSumComparison"]["directLoss"]
        self.assertEqual(comparison["publishedNational"], 4011.1)
        self.assertEqual(comparison["roundedProvinceSubtotal"], 4012.3)
        self.assertEqual(published["coverage"]["sourcePrintedZeros"], 9)

    def test_invalid_row_and_unknown_field_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "Invalid provincial table row"):
            self.build("impact", lambda d: d["regions"].append(d["regions"][0]))
        with self.assertRaisesRegex(ValueError, "Missing field"):
            self.build("energy", lambda d: d["pv"]["rows"]["110000"].pop("cumulativeTotal"))


if __name__ == "__main__":
    unittest.main()
