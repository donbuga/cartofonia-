import hashlib
import importlib.util
import io
import json
import random
import struct
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from test_dump_extract import row, ARTIST

spec=importlib.util.spec_from_file_location("blocks",Path(__file__).parents[1]/"scripts/extract-mb-blocks.py")
blocks=importlib.util.module_from_spec(spec)
spec.loader.exec_module(blocks)

class Reader:
    def __init__(self,data,budget):
        self.source=blocks.INITIAL
        self.data,self.total,self.budget,self.used=data,len(data),budget,0
        self.hash=hashlib.sha256()
    def get(self,start,length):
        if start<0 or start+length>self.total or length+self.used>self.budget:
            raise ValueError("range budget")
        self.used+=length
        chunk=self.data[start:start+length]
        self.hash.update(struct.pack("<QQ",start,length));self.hash.update(chunk)
        return chunk

def fixture(directory):
    rand=random.Random(42)
    lines=[json.dumps({**row(),"title":f"Fixture {i}","annotation":rand.randbytes(430).hex()}).encode()+b"\n" for i in range(50)]
    path=directory/"input.tar"
    with tarfile.open(path,"w") as tar:
        for name,data in [("README",b"metadata"),("mbdump/release",b"".join(lines)),("after",b"not json")]:
            item=tarfile.TarInfo(name);item.size=len(data);tar.addfile(item,io.BytesIO(data))
    compressed=subprocess.check_output(["xz","--block-size=4096","--check=crc64","-c",str(path)])
    return compressed

class TestBlocks(unittest.TestCase):
    def test_resume_and_boundary_records(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(blocks.dump,"MAX_LINE",4096),patch.object(blocks,"MAX_RAW",16384):
            directory=Path(tmp); data=fixture(directory); targets={"artistIds":[ARTIST]}; titles=[]; iterations=0
            while True:
                output=directory/"selection.ndjson"
                report=blocks.next_batch(Reader(data,100000),targets,output,directory)
                titles.extend(json.loads(line)["title"] for line in output.read_text().splitlines())
                iterations+=1
                self.assertGreater(report["endBlock"],report["startBlock"])
                self.assertEqual(report["previousCursor"],targets.get("bulkCursor"))
                targets["bulkCursor"]=report["cursor"]
                self.assertLess(iterations,40)
                if report["cursor"]["complete"]:break
            self.assertGreater(iterations,1);self.assertEqual(titles,[f"Fixture {i}" for i in range(50)])
            self.assertEqual(len(set(titles)),50)
    def test_corrupt_index_and_block_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            data=fixture(Path(tmp))
            header,records,_=blocks.read_index(Reader(data,100000))
            bad=bytearray(data);bad[-14]^=1
            with self.assertRaises(ValueError):blocks.read_index(Reader(bytes(bad),100000))
            bad=bytearray(data);record=records[0];bad[record.pos+record.length-5]^=1
            with self.assertRaises((blocks.lzma.LZMAError,ValueError)):
                blocks.decode_block(Reader(bytes(bad),100000),header,record,io.BytesIO())
    def test_changed_index_and_tiny_budget_refused(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(blocks.dump,"MAX_LINE",4096),patch.object(blocks,"MAX_RAW",16384):
            directory=Path(tmp);data=fixture(directory);out=directory/"out"
            report=blocks.next_batch(Reader(data,100000),{"artistIds":[ARTIST]},out,directory)
            cursor={**report["cursor"],"indexSha256":"a"*64}
            with self.assertRaisesRegex(ValueError,"Cambió el índice"):
                blocks.next_batch(Reader(data,100000),{"bulkCursor":cursor},out,directory)
            with self.assertRaises(ValueError):blocks.next_batch(Reader(data,100),{"artistIds":[ARTIST]},out,directory)


class TestArtistBlocks(unittest.TestCase):
    def test_artist_projection_and_real_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            artist={"id":ARTIST,"name":"An artist","type":"Person","country":"CL","begin-area":{"iso-3166-1-codes":["CL"],"private":"ignore"},"relations":[{"type":"wikidata","url":{"resource":"https://www.wikidata.org/wiki/Q1","more":"ignore"}},{"type":"other"}],"genres":[{"name":"not copied"}]}
            content=(json.dumps(artist)+"\n").encode()
            path=directory/"input.tar"
            with tarfile.open(path,"w") as tar:
                member=tarfile.TarInfo("mbdump/artist");member.size=len(content);tar.addfile(member,io.BytesIO(content))
            reader=Reader(subprocess.check_output(["xz","--block-size=4096","-c",str(path)]),100000)
            reader.source=blocks.ROOT+"20261222-001001/artist.tar.xz"
            out=directory/"out"
            report=blocks.next_batch(reader,{"artistIds":[ARTIST]},out,directory,"artist",blocks.select_artist)
            self.assertEqual(report["selected"],1)
            item=json.loads(out.read_text());self.assertNotIn("genres",item);self.assertNotIn("private",item["begin-area"])
            self.assertEqual(item["relations"],[{"type":"wikidata","url":{"resource":"https://www.wikidata.org/wiki/Q1"}}])
    def test_new_snapshot_anchor_uses_approximate_position(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(blocks.dump,"MAX_LINE",4096),patch.object(blocks,"MAX_RAW",16384):
            directory=Path(tmp);data=fixture(directory);out=directory/"out"
            first=blocks.next_batch(Reader(data,100000),{"artistIds":[ARTIST]},out,directory)
            current=Reader(data,100000);current.source=blocks.ROOT+"20261223-001001/release.tar.xz"
            next_report=blocks.next_batch(current,{"artistIds":[ARTIST],"bulkCursor":first["cursor"]},out,directory)
            self.assertEqual(next_report["startBlock"],first["cursor"]["nextBlock"])
            self.assertNotEqual(next_report["cursor"]["source"],first["cursor"]["source"])

if __name__=="__main__":unittest.main()
