"""ETOPO 2022 GeoTIFF -> equirectangular 16-bit height texture (R = high byte, G = low byte).

Usage: python3 -I tools/make_heightmap.py <ETOPO .tif> [--width 2048] [--out data]

Each output texel covers a latitude/longitude cell. Its value is the mean of the
source cells whose centers fall inside that latitude/longitude range.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image

H_MIN, H_MAX = -11000.0, 9000.0          # metres, encoding range
POINTS = {                                # name: (lat, lon), reference only
    'Everest': (27.9881, 86.9250),
    'Baekdusan': (42.0063, 128.0567),
    'Challenger Deep': (11.3733, 142.5917),
}


def read_geotiff(path):
    with tifffile.TiffFile(path) as tif:
        page = tif.pages[0]
        tie = page.tags['ModelTiepointTag'].value      # (i, j, k, x, y, z)
        scale = page.tags['ModelPixelScaleTag'].value  # (dx, dy, dz)
        data = page.asarray().astype(np.float32)
    lon0, lat0 = tie[3], tie[4]                        # upper-left corner
    dlon, dlat = scale[0], scale[1]
    nodata = None
    return data, lon0, lat0, dlon, dlat, nodata


def source_centers(n, origin, step, sign):
    return origin + sign * (np.arange(n) + 0.5) * step


def bin_starts(centers, edges):
    """Index of the first source cell whose center is >= each edge (centers ascending)."""
    return np.searchsorted(centers, edges[:-1], side='left')


def resample(data, lon0, lat0, dlon, dlat, width):
    height = width // 2
    rows, cols = data.shape
    lon_c = source_centers(cols, lon0, dlon, +1)       # west -> east
    lat_c = source_centers(rows, lat0, dlat, -1)       # north -> south
    # output longitude edges -180..180, latitude edges 90..-90 (row 0 = north)
    lon_edges = np.linspace(-180.0, 180.0, width + 1)
    lat_edges = np.linspace(90.0, -90.0, height + 1)
    col_start = bin_starts(lon_c, lon_edges)
    row_start = bin_starts(-lat_c, -lat_edges)         # make latitude ascending for searchsorted
    col_sum = np.add.reduceat(data, col_start, axis=1)
    col_cnt = np.diff(np.append(col_start, cols))
    sums = np.add.reduceat(col_sum, row_start, axis=0)
    row_cnt = np.diff(np.append(row_start, rows))
    return sums / np.outer(row_cnt, col_cnt)


def encode(h):
    q = np.clip(np.round((h - H_MIN) / (H_MAX - H_MIN) * 65535.0), 0, 65535).astype(np.uint16)
    rgb = np.zeros(h.shape + (3,), np.uint8)
    rgb[..., 0] = q >> 8
    rgb[..., 1] = q & 255
    return rgb, q


def decode(q):
    return H_MIN + q.astype(np.float64) / 65535.0 * (H_MAX - H_MIN)


def texel(lat, lon, width):
    """Same convention the shader uses: u = (lon + 180) / 360, v = (90 - lat) / 180 (v = 0 at north)."""
    u = (lon + 180.0) / 360.0
    v = (90.0 - lat) / 180.0
    return min(int(u * width), width - 1), min(int(v * (width // 2)), width // 2 - 1), u, v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('tif', type=Path)
    ap.add_argument('--width', type=int, default=2048)
    ap.add_argument('--out', type=Path, default=Path(__file__).resolve().parents[1] / 'data')
    a = ap.parse_args()
    data, lon0, lat0, dlon, dlat, _ = read_geotiff(a.tif)
    h = resample(data, lon0, lat0, dlon, dlat, a.width)
    rgb, q = encode(h)
    a.out.mkdir(parents=True, exist_ok=True)
    name = f'height_{a.width}x{a.width // 2}.png'
    Image.fromarray(rgb, 'RGB').save(a.out / name, optimize=True)
    preview = np.clip((h - H_MIN) / (H_MAX - H_MIN) * 255, 0, 255).astype(np.uint8)
    Image.fromarray(preview, 'L').resize((1024, 512)).save(a.out / 'preview_gray_1024.png')

    checks = {}
    for label, (lat, lon) in POINTS.items():
        i, j, u, v = texel(lat, lon, a.width)
        si = int((lon - lon0) / dlon)
        sj = int((lat0 - lat) / dlat)
        checks[label] = {'lat': lat, 'lon': lon, 'u': round(u, 6), 'v': round(v, 6), 'texel': [i, j],
                         'texture_m': round(float(decode(q[j, i])), 1),
                         'source_cell_m': round(float(data[sj, si]), 1)}
    meta = {'source_file': a.tif.name, 'source_sha256': hashlib.sha256(a.tif.read_bytes()).hexdigest(),
            'source_shape': list(data.shape), 'source_origin_lonlat': [lon0, lat0],
            'source_step_deg': [dlon, dlat], 'output': name, 'output_shape': [a.width // 2, a.width],
            'encoding': {'range_m': [H_MIN, H_MAX], 'q16': 'R*256+G', 'formula': 'h = min + q/65535*(max-min)',
                         'step_m': round((H_MAX - H_MIN) / 65535, 3)},
            'uv_convention': 'u=(lon+180)/360, v=(90-lat)/180, row 0 = north',
            'stats_m': {'min': round(float(h.min()), 1), 'max': round(float(h.max()), 1),
                        'land_fraction': round(float((h > 0).mean()), 4)},
            'checks': checks,
            'citation': 'NOAA NCEI (2022): ETOPO 2022 Global Relief Model. DOI 10.25921/fd45-gt74'}
    (a.out / 'height_meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2))
    print(json.dumps({k: meta[k] for k in ('source_shape', 'stats_m', 'checks')}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
