import importlib.util
import io
import json
import os
import tarfile
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("dump", Path(__file__).parents[1]/"scripts/extract-mb-dump.py")
dump = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dump)
ARTIST = "11111111-1111-4111-8111-111111111111"
GROUP = "22222222-2222-4222-8222-222222222222"
def row(artist=ARTIST, status="Official"):
    return {"id":"33333333-3333-4333-8333-333333333333","title":"Fixture","status":status,"artist-credit":[{"name":"Fixture","artist":{"id":artist}}],"release-group":{"id":GROUP,"primary-type":"Album","title":"Fixture"},"media":[{"position":1,"track-count":1,"tracks":[{"position":1,"title":"Fixture"}]}],"annotation":"Do not copy","genres":[{"name":"Do not copy"}]}
def archive(path, lines):
    with tarfile.open(path,"w:xz") as tar:
        data=b"".join(line if isinstance(line,bytes) else (json.dumps(line)+"\n").encode() for line in lines)
        entry=tarfile.TarInfo("mbdump/release")
        entry.size=len(data)
        tar.addfile(entry,io.BytesIO(data))
class TestDumpExtract(unittest.TestCase):
    def test_filter_and_projection(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"release.tar.xz";o=Path(tmp)/"selection.ndjson"
            archive(p,[row(),row(status="Bootleg"),row(artist="44444444-4444-4444-8444-444444444444")])
            stats=dump.extract(p,o,{"artistIds":[ARTIST]})
            self.assertEqual(stats["scanned"],3);self.assertEqual(stats["selected"],1)
            selected=json.loads(o.read_text());self.assertNotIn("annotation",selected);self.assertNotIn("genres",selected)
            self.assertEqual(selected["media"][0]["tracks"][0]["title"],"Fixture")
    def test_truncated_prefix_only_complete_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"release.tar.xz";o=Path(tmp)/"selection.ndjson";partial=Path(tmp)/"prefix"
            # Incompressible padding forces the missing tail to be visible.
            rows=[row()]+[{**row(), "annotation":os.urandom(50000).hex()} for _ in range(12)]
            archive(p,rows);raw=p.read_bytes();partial.write_bytes(raw[:len(raw)//2])
            stats=dump.extract(partial,o,{"artistIds":[ARTIST]},partial=True)
            self.assertTrue(stats["truncated"]);self.assertGreater(stats["selected"],0);self.assertLess(stats["selected"],len(rows))
            for line in o.read_text().splitlines():json.loads(line)
            with self.assertRaises((EOFError,tarfile.ReadError)):dump.extract(partial,o,{"artistIds":[ARTIST]},partial=False)
    def test_malformed_complete_line_fails_even_with_partial_mode(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"release.tar.xz";o=Path(tmp)/"selection.ndjson"
            archive(p,[row(),b"broken\n"])
            with self.assertRaises(json.JSONDecodeError):dump.extract(p,o,{"artistIds":[ARTIST]},partial=True)
if __name__=="__main__":unittest.main()
