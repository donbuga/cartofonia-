#!/usr/bin/env python3
"""Extract the CC0 subset of complete release lines from an official MB JSON dump.
No temporary uncompressed dump, HTTP API calls, images, annotations or lyrics.
"""
import argparse
import hashlib
import json
import re
import tarfile
import tempfile
import time
import urllib.request
from pathlib import Path

SOURCE = re.compile(r"https://data\.metabrainz\.org/pub/musicbrainz/data/json-dumps/\d{8}-\d{6}/release\.tar\.xz")
MBID = re.compile(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")
MAX_LINE = 32 * 1024 * 1024
MAX_SELECTED = 20000
MAX_OUTPUT = 128 * 1024 * 1024

def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()

def download_prefix(source, path, mib):
    """One bounded Range request. Refuse a server that ignores the range."""
    if not SOURCE.fullmatch(source) or not 1 <= mib <= 256:
        raise ValueError("Fuente o presupuesto inválido")
    size = mib * 1024 * 1024
    req = urllib.request.Request(source, headers={
        "Range": f"bytes=0-{size-1}", "Accept-Encoding": "identity",
        "User-Agent": "Cartofonia/0.6.6 (https://github.com/donbuga/cartofonia-/issues)"
    })
    h = hashlib.sha256()
    remaining = size
    deadline = time.monotonic() + 180
    with urllib.request.urlopen(req, timeout=25) as response, open(path, "wb") as output:
        expected = re.fullmatch(r"bytes 0-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
        if (response.status != 206 or response.geturl() != source or not expected
                or int(expected[1]) != size-1 or int(expected[2]) <= size
                or response.headers.get("Content-Encoding", "identity") != "identity"):
            raise ValueError("El servidor no confirmó el rango; se cancela sin descarga completa")
        while remaining:
            if time.monotonic() >= deadline:
                raise TimeoutError("Presupuesto de descarga agotado")
            block = response.read(min(1024 * 1024, remaining))
            if not block:
                raise EOFError("Descarga de rango incompleta")
            output.write(block)
            h.update(block)
            remaining -= len(block)
    return h.hexdigest(), size

def keys(value, allowed):
    return {k: value[k] for k in allowed if k in value} if isinstance(value, dict) else {}

def credits(rows):
    if not isinstance(rows, list):
        return None
    return [{**keys(r, ("name", "joinphrase")), "artist": keys(r.get("artist"), ("id", "name"))}
            for r in rows if isinstance(r, dict)] if all(isinstance(r, dict) for r in rows) else None

def project(row):
    group = row.get("release-group")
    result = keys(row, ("id", "title", "status", "date", "country"))
    result["artist-credit"] = credits(row.get("artist-credit"))
    result["release-group"] = {**keys(group, ("id", "title", "primary-type", "secondary-types", "first-release-date")),
                               "artist-credit": credits(group.get("artist-credit"))} if isinstance(group, dict) else None
    result["cover-art-archive"] = keys(row.get("cover-art-archive"), ("front",))
    media = []
    if not isinstance(row.get("media"), list):
        return None
    for medium in row["media"]:
        if not isinstance(medium, dict) or not isinstance(medium.get("tracks"), list):
            return None
        tracks = []
        for track in medium["tracks"]:
            if not isinstance(track, dict):
                return None
            rec = track.get("recording")
            tracks.append({**keys(track, ("title", "position", "number", "length")),
                           "artist-credit": credits(track.get("artist-credit")),
                           "recording": {**keys(rec, ("title", "length")), "artist-credit": credits(rec.get("artist-credit"))}
                                        if isinstance(rec, dict) else None})
        media.append({**keys(medium, ("position", "track-count")), "tracks": tracks})
    result["media"] = media
    return result

def extract(archive, output, targets, partial=False):
    ids = set(targets["artistIds"])
    if not ids or any(not MBID.fullmatch(v) for v in ids):
        raise ValueError("Identidades de artista no válidas")
    wanted = set(targets.get("pendingAlbums", []))
    existing = set(targets.get("existingAlbums", []))
    stats = dict(scanned=0, selected=0, invalid=0, oversized=0, truncated=False, bytesWritten=0)
    found = False
    # Streaming tar, never unpack archive paths. Only the documented member.
    with open(output, "wb") as out:
        try:
            with tarfile.open(archive, "r|xz") as tar:
                for item in tar:
                    if item.name.lstrip("./") != "mbdump/release" or not item.isfile():
                        continue
                    found = True
                    entry = tar.extractfile(item)
                    while True:
                        line = entry.readline(MAX_LINE + 1)
                        if not line:
                            break
                        if len(line) > MAX_LINE:
                            stats["oversized"] += 1
                            while line and not line.endswith(b"\n"):
                                line = entry.readline(MAX_LINE + 1)
                            continue
                        # Do not parse or publish an incomplete last line.
                        if not line.endswith(b"\n"):
                            if not partial:
                                raise ValueError("Registro sin fin de línea en dump completo")
                            stats["truncated"] = True
                            break
                        stats["scanned"] += 1
                        row = json.loads(line)
                        if not isinstance(row, dict):
                            raise ValueError("Entidad de edición inválida")
                        group = row.get("release-group")
                        credit = credits(row.get("artist-credit"))
                        if (row.get("status") != "Official" or not credit or len(credit) != 1
                                or credit[0]["artist"].get("id") not in ids or not isinstance(group, dict)):
                            continue
                        gid = group.get("id")
                        if gid in existing and gid not in wanted:
                            continue
                        if gid not in wanted and group.get("primary-type") != "Album":
                            continue
                        projected = project(row)
                        if projected is None:
                            stats["invalid"] += 1
                            continue
                        encoded = (json.dumps(projected, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
                        if stats["selected"] >= MAX_SELECTED or stats["bytesWritten"] + len(encoded) > MAX_OUTPUT:
                            raise ValueError("Selección excede presupuesto; acotar los artistas antes de importar")
                        out.write(encoded)
                        stats["selected"] += 1
                        stats["bytesWritten"] += len(encoded)
                    # For full dump, continue reading tar to verify stream structure.
        except (EOFError, tarfile.ReadError) as error:
            # A partial range ends by design mid-stream. Other parsing/corruption errors fail.
            if not partial or not found or (not isinstance(error, EOFError) and "unexpected end of data" not in str(error)):
                raise
            stats["truncated"] = True
    if not found:
        raise ValueError("No se encontró mbdump/release")
    return stats

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True)
    p.add_argument("--targets", required=True)
    p.add_argument("--output", required=True)
    p.add_argument("--report", required=True)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--archive")
    mode.add_argument("--prefix-mib", type=int)
    p.add_argument("--sha256", help="SHA256 oficial del archivo completo (requerido con --archive)")
    args = p.parse_args()
    if not SOURCE.fullmatch(args.source):
        p.error("Solo URLs oficiales fechadas de release.tar.xz")
    targets = json.loads(Path(args.targets).read_text())
    with tempfile.TemporaryDirectory(prefix="cartofonia-dump-") as tmp:
        if args.archive:
            if not args.sha256 or not re.fullmatch(r"[a-f0-9]{64}", args.sha256):
                p.error("Se requiere el SHA256 oficial")
            archive = Path(args.archive)
            digest = sha256_file(archive)
            if digest != args.sha256:
                raise ValueError("SHA256 del archivo completo no coincide")
            size = archive.stat().st_size
            partial = False
        else:
            archive = Path(tmp) / "release-prefix.tar.xz"
            digest, size = download_prefix(args.source, archive, args.prefix_mib)
            partial = True
        stats = extract(archive, args.output, targets, partial)
        report = dict(**stats, source=args.source, mode="prefix" if partial else "full",
                      sha256=digest, bytesReceived=size, selectedSha256=sha256_file(args.output))
        Path(args.report).write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
