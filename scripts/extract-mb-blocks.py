#!/usr/bin/env python3
"""Bounded, resumable random access to the official single-stream XZ release dump."""
import argparse
import hashlib
import importlib.util
import io
import json
import lzma
import re
import struct
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import zlib
from pathlib import Path
from typing import NamedTuple

_spec = importlib.util.spec_from_file_location("dump_extract", Path(__file__).with_name("extract-mb-dump.py"))
dump = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dump)
MIB = 1024 * 1024
MAX_INDEX = 4 * MIB
MAX_RAW = 1536 * MIB
MAX_BLOCK = 512 * MIB
ROOT = "https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/"
INITIAL = ROOT + "20261222-001001/release.tar.xz"
DUMP_SOURCE = re.compile(r"https://data\.metabrainz\.org/pub/musicbrainz/data/json-dumps/\d{8}-\d{6}/(?:release|artist)\.tar\.xz")
MAGIC = b"\xfd7zXZ\x00"
USER_AGENT = "Cartofonia/0.6.7 (https://github.com/donbuga/cartofonia-/issues)"

class Block(NamedTuple):
    pos: int
    raw: int
    unpadded: int
    length: int
    size: int

def crc(data):
    return struct.pack("<I", zlib.crc32(data) & 0xffffffff)

def vli(value):
    if not 0 <= value < 2**63:
        raise ValueError("VLI fuera de rango")
    result = bytearray()
    while value >= 128:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)

def read_vli(data, pos):
    start, value = pos, 0
    for shift in range(0, 63, 7):
        if pos >= len(data):
            raise ValueError("VLI truncado")
        byte = data[pos]
        pos += 1
        value |= (byte & 127) << shift
        if byte < 128:
            if data[start:pos] != vli(value):
                raise ValueError("VLI no canónico")
            return value, pos
    raise ValueError("VLI demasiado largo")

def round4(n):
    return (n + 3) & ~3

def make_index(records):
    prefix = b"\x00" + vli(len(records)) + b"".join(vli(u) + vli(r) for u, r in records)
    prefix += bytes((-len(prefix)) % 4)
    return prefix + crc(prefix)

class HTTPRange:
    def __init__(self, source, budget):
        if not DUMP_SOURCE.fullmatch(source):
            raise ValueError("Fuente no oficial")
        self.source, self.budget = source, budget
        self.used, self.total, self.validator = 0, None, None
        self.hash = hashlib.sha256()
        self.deadline = time.monotonic() + 240
    def get(self, start, length):
        if start < 0 or length < 1 or self.used + length > self.budget or time.monotonic() >= self.deadline:
            raise ValueError("Presupuesto del rango agotado")
        headers = {"Range":f"bytes={start}-{start+length-1}","Accept-Encoding":"identity","User-Agent":USER_AGENT}
        if self.validator:
            headers["If-Range"] = self.validator
        req = urllib.request.Request(self.source, headers=headers)
        with urllib.request.urlopen(req, timeout=25) as res:
            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", res.headers.get("Content-Range", ""))
            etag = res.headers.get("ETag")
            validator = etag if etag and not etag.startswith("W/") else res.headers.get("Last-Modified")
            if (res.status != 206 or res.geturl() != self.source or not match
                or int(match[1]) != start or int(match[2]) != start+length-1
                or int(match[3]) <= start+length-1 or (self.total is not None and int(match[3]) != self.total)
                or (self.validator and validator != self.validator)
                or res.headers.get("Content-Encoding", "identity") != "identity"):
                raise ValueError("El servidor no confirmó el rango o cambió la fuente")
            self.total = int(match[3])
            if self.validator is None:
                self.validator = validator
            result = bytearray()
            while len(result) < length:
                if time.monotonic() >= self.deadline:
                    raise TimeoutError("Presupuesto temporal de descarga agotado")
                chunk = res.read(min(MIB, length-len(result)))
                if not chunk:
                    raise EOFError("Rango incompleto")
                result.extend(chunk)
            self.used += length
            # Hash binds each exact request and its content, not the full remote file.
            self.hash.update(struct.pack("<QQ", start, length))
            self.hash.update(result)
            return bytes(result)

def read_index(reader):
    header = reader.get(0, 12)
    if header[:6] != MAGIC or header[6] != 0 or header[7] not in (1,4,10) or header[8:] != crc(header[6:8]):
        raise ValueError("Cabecera XZ inválida o sin comprobación de integridad")
    footer = reader.get(reader.total-12, 12)
    if footer[-2:] != b"YZ" or footer[:4] != crc(footer[4:10]) or footer[8:10] != header[6:8]:
        raise ValueError("Pie XZ inválido (se requiere un flujo único sin padding)")
    size = (struct.unpack("<I", footer[4:8])[0]+1)*4
    if not 8 <= size <= MAX_INDEX or reader.total-12-size < 12:
        raise ValueError("Tamaño de índice inválido")
    raw = reader.get(reader.total-12-size, size)
    if raw[0] != 0 or crc(raw[:-4]) != raw[-4:]:
        raise ValueError("CRC del índice XZ inválido")
    n, off = read_vli(raw[:-4], 1)
    if not 1 <= n <= 500000:
        raise ValueError("Número de bloques fuera de presupuesto")
    blocks, pos, unpacked = [], 12, 0
    for _ in range(n):
        unpadded, off = read_vli(raw[:-4], off)
        count, off = read_vli(raw[:-4], off)
        length = round4(unpadded)
        if unpadded < 5 or count < 1 or pos+length > reader.total-12-size:
            raise ValueError("Registro de bloque XZ inválido")
        blocks.append(Block(pos, unpacked, unpadded, length, count))
        pos += length
        unpacked += count
    if pos != reader.total-12-size or len(raw)-4-off not in range(4) or any(raw[off:-4]):
        raise ValueError("Índice no cubre un solo flujo XZ completo")
    return header, blocks, hashlib.sha256(header+raw+footer).hexdigest()

def decode_block(reader, header, block, out):
    if block.size > MAX_BLOCK:
        raise ValueError("Bloque descomprimido supera presupuesto")
    compressed = reader.get(block.pos, block.length)
    index = make_index([(block.unpadded, block.size)])
    tail = struct.pack("<I",len(index)//4-1)+header[6:8]
    footer = crc(tail)+tail+b"YZ"
    decoder = lzma.LZMADecompressor(format=lzma.FORMAT_XZ, memlimit=512*MIB)
    count = 0
    pieces = (header, compressed, index, footer)
    for piece in pieces:
        if decoder.eof:
            raise ValueError("Fin XZ prematuro")
        data = decoder.decompress(piece,max_length=MIB)
        while True:
            count += len(data)
            if count > block.size:
                raise ValueError("Tamaño descomprimido excede índice")
            out.write(data)
            if decoder.eof or decoder.needs_input:
                break
            data = decoder.decompress(b"",max_length=MIB)
    if not decoder.eof or decoder.unused_data or count != block.size:
        raise ValueError("Bloque XZ incompleto o tamaño incorrecto")

def locate_member(reader, header, blocks, temp, cache, entity="release"):
    # Only inspect initial complete blocks, never extract TAR paths.
    path = temp/"header.tar"
    with open(path,"wb") as out:
        for i,b in enumerate(blocks[:4]):
            start = out.tell()
            if start+b.size > MAX_RAW:
                raise ValueError("Cabecera TAR excede presupuesto")
            decode_block(reader,header,b,out)
            out.flush()
            cache[i]=(path,start,b.size)
            try:
                with tarfile.open(path,"r|") as tar:
                    for item in tar:
                        if item.name.lstrip("./") == "mbdump/"+entity and item.isfile():
                            end=item.offset_data+item.size
                            if item.size <= 0 or end > blocks[-1].raw+blocks[-1].size:
                                raise ValueError("Miembro TAR inválido")
                            return item.offset_data,end
            except tarfile.ReadError as e:
                if "unexpected end of data" not in str(e):
                    raise
    raise ValueError("No se halló la cabecera del miembro del volcado en el presupuesto")

def copy_block(cache, i, out):
    path,start,size=cache[i]
    with open(path,"rb") as src:
        src.seek(start)
        while size:
            chunk=src.read(min(MIB,size))
            if not chunk:
                raise EOFError("Bloque local incompleto")
            out.write(chunk)
            size-=len(chunk)

def batch_plan(blocks, start, member_start, member_end, budget, cache):
    if start >= len(blocks) or blocks[start].raw >= member_end:
        return start,start
    # Look back over at least one maximum line, so lines spanning boundaries
    # are selected once in the batch containing their terminating newline.
    first=start
    while first>0 and blocks[first].raw>max(member_start,blocks[start].raw-dump.MAX_LINE):
        first-=1
    need=0
    raw=0
    end=first
    while end<len(blocks) and (end<=start or blocks[end].raw<member_end):
        block=blocks[end]
        cost=0 if end in cache else block.length
        if need+cost>budget or raw+block.size>MAX_RAW or block.size>MAX_BLOCK:
            break
        need+=cost
        raw+=block.size
        end+=1
    if end<=start:
        raise ValueError("No cabe un bloque nuevo más su solapamiento; aumentar presupuesto hasta 256 MiB")
    return first,end

def select_window(path, raw_start, member_start, member_end, owned_start, owned_end, targets, output, selector=dump.select_line):
    ids,wanted,existing=dump.target_sets(targets)
    stats=dump.selection_stats()
    low=max(raw_start,member_start)
    high=min(owned_end,member_end)
    if high<=low:
        Path(output).write_bytes(b"")
        return stats
    with open(path,"rb") as f,open(output,"wb") as out:
        f.seek(low-raw_start)
        pos=low
        if low>member_start:
            # This could be a partial line. Lookback guarantees that if it is
            # <= MAX_LINE its ending is before, or exactly at, owned_start.
            while pos<high:
                line=f.readline(min(dump.MAX_LINE+1, high-pos))
                if not line:
                    raise EOFError("Ventana local incompleta")
                pos+=len(line)
                if line.endswith(b"\n"):
                    if pos>owned_start:
                        stats["oversized"]+=1
                    break
        while pos<high:
            line=f.readline(min(dump.MAX_LINE+1,high-pos))
            if not line:
                raise EOFError("Ventana local incompleta")
            pos+=len(line)
            if len(line)>dump.MAX_LINE:
                while not line.endswith(b"\n") and pos<high:
                    line=f.readline(min(dump.MAX_LINE+1,high-pos))
                    if not line:
                        raise EOFError("Ventana local incompleta")
                    pos+=len(line)
                if pos>owned_start:
                    stats["oversized"]+=1
                continue
            if not line.endswith(b"\n"):
                stats["truncated"]=True
                if high==member_end:
                    raise ValueError("Miembro TAR termina sin línea JSON completa")
                break
            if pos>owned_start:
                selector(line,out,ids,wanted,existing,stats)
    return stats

def next_batch(reader,targets,output,temp,entity="release",selector=dump.select_line):
    header,blocks,index_hash=read_index(reader)
    previous=targets.get("bulkCursor")
    cache={}
    if previous and previous["source"]==reader.source:
        if (previous["indexSha256"]!=index_hash or previous["fileSize"]!=reader.total
            or previous["totalBlocks"]!=len(blocks)):
            raise ValueError("Cambió el índice del snapshot; no se reutiliza el cursor")
        member_start,member_end=previous["memberStart"],previous["memberEnd"]
        start=previous["nextBlock"]
        if not 0<=start<=len(blocks) or not 0<=member_start<member_end<=blocks[-1].raw+blocks[-1].size:
            raise ValueError("Cursor fuera de rango")
    else:
        member_start,member_end=locate_member(reader,header,blocks,temp,cache,entity)
        skip=targets.get("bootstrapPrefixBytes",0) if reader.source==INITIAL and not previous else 0
        start=next((i for i,b in enumerate(blocks) if b.raw+b.size>member_start and b.pos+b.length>skip),len(blocks))
        if previous and not previous["complete"]:
            anchor=min(len(blocks)-1,previous["nextBlock"]*len(blocks)//previous["totalBlocks"])
            if blocks[anchor].raw<member_end:
                start=max(start,anchor)
    first,end=batch_plan(blocks,start,member_start,member_end,reader.budget-reader.used,cache)
    if end==start:
        Path(output).write_bytes(b"")
        stats=dump.selection_stats()
    else:
        path=temp/"window.raw"
        with open(path,"wb") as out:
            for i in range(first,end):
                if i in cache:
                    copy_block(cache,i,out)
                else:
                    decode_block(reader,header,blocks[i],out)
        stats=select_window(path,blocks[first].raw,member_start,member_end,blocks[start].raw,
            blocks[end-1].raw+blocks[end-1].size,targets,output,selector)
    complete=end==len(blocks) or blocks[end].raw>=member_end
    cursor=dict(source=reader.source,indexSha256=index_hash,fileSize=reader.total,totalBlocks=len(blocks),
                memberStart=member_start,memberEnd=member_end,nextBlock=end,complete=complete)
    return dict(**stats,source=reader.source,mode="blocks",sha256=reader.hash.hexdigest(),
        bytesReceived=reader.used,selectedSha256=dump.sha256_file(output),previousCursor=previous,
        cursor=cursor,firstBlock=first,startBlock=start,endBlock=end)

def latest_snapshot(after):
    # Called only if the prior snapshot has disappeared, never on rate/access errors.
    req=urllib.request.Request(ROOT,headers={"User-Agent":USER_AGENT,"Accept-Encoding":"identity"})
    with urllib.request.urlopen(req,timeout=20) as res:
        if res.geturl()!=ROOT:
            raise ValueError("Índice de snapshots no oficial")
        raw=res.read(MIB+1)
        if len(raw)>MIB:
            raise ValueError("Índice de snapshots demasiado grande")
    dates=sorted(set(re.findall(rb'href="(\d{8}-\d{6})/"',raw)),reverse=True)
    for date in dates:
        candidate=ROOT+date.decode()+"/"+after.rsplit("/",1)[-1]
        if candidate>after:
            return candidate
    raise ValueError("No hay un snapshot oficial más reciente")

def select_artist(line,out,ids,_wanted,_existing,stats):
    stats["scanned"]+=1
    row=json.loads(line)
    if not isinstance(row,dict):
        raise ValueError("Entidad de artista inválida")
    if row.get("id") not in ids:
        return
    projected=dump.keys(row,("id","name","type","country"))
    projected["begin-area"]=dump.keys(row.get("begin-area"),("iso-3166-1-codes",))
    relations=row.get("relations",[])
    if not isinstance(relations,list):
        raise ValueError("Relaciones de artista inválidas")
    projected["relations"]=[{"type":"wikidata","url":dump.keys(r.get("url"),("resource",))}
        for r in relations if isinstance(r,dict) and r.get("type")=="wikidata"]
    encoded=(json.dumps(projected,ensure_ascii=False,separators=(",",":"))+"\n").encode()
    if stats["selected"]>=dump.MAX_SELECTED or stats["bytesWritten"]+len(encoded)>dump.MAX_OUTPUT:
        raise ValueError("Selección de artistas fuera de presupuesto")
    out.write(encoded);stats["selected"]+=1;stats["bytesWritten"]+=len(encoded)

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source",required=True,help="auto o URL oficial fechada")
    p.add_argument("--entity",choices=("release","artist"),default="release")
    p.add_argument("--budget-mib",type=int,default=128)
    p.add_argument("--targets",required=True)
    p.add_argument("--output",required=True)
    p.add_argument("--report",required=True)
    args=p.parse_args()
    if not 16<=args.budget_mib<=256:
        p.error("Presupuesto permitido: 16 a 256 MiB")
    targets=json.loads(Path(args.targets).read_text())
    previous=targets.get("bulkCursor")
    source=(previous["source"] if previous else ROOT+"20261222-001001/"+args.entity+".tar.xz") if args.source=="auto" else args.source
    if not source.endswith("/"+args.entity+".tar.xz"):
        p.error("Entidad y fuente no coinciden")
    selector=select_artist if args.entity=="artist" else dump.select_line
    if args.source=="auto" and previous and previous["complete"]:
        source=latest_snapshot(source)
    with tempfile.TemporaryDirectory(prefix="cartofonia-blocks-") as folder:
        reader=HTTPRange(source,args.budget_mib*MIB)
        try:
            result=next_batch(reader,targets,args.output,Path(folder),args.entity,selector)
        except urllib.error.HTTPError as e:
            if args.source!="auto" or e.code!=404 or reader.used:
                raise
            source=latest_snapshot(source)
            reader=HTTPRange(source,args.budget_mib*MIB)
            result=next_batch(reader,targets,args.output,Path(folder),args.entity,selector)
        Path(args.report).write_text(json.dumps(result,indent=2)+"\n")
        print(json.dumps(result,indent=2))

if __name__=="__main__":
    main()
