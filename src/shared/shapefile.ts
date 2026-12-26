import { zipSync, strToU8 } from 'fflate';
import type { GeoFeature } from './javaSpatialData.ts';

const WGS84_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]';

function writeDbfString(view: DataView, offset: number, value: string, maxLen: number) {
  const bytes = strToU8(value.slice(0, maxLen));
  for (let i = 0; i < maxLen; i++) {
    view.setUint8(offset + i, i < bytes.length ? bytes[i] : 0x20);
  }
}

function buildDbf(features: GeoFeature<GeoJSON.Point>[]): Uint8Array {
  const fields = [
    { name: 'ID', length: 24 },
    { name: 'NAME', length: 64 },
    { name: 'CATEGORY', length: 24 },
    { name: 'CITY', length: 32 },
    { name: 'PROVINCE', length: 32 },
  ];
  const recordLen = 1 + fields.reduce((acc, f) => acc + f.length, 0);
  const headerLen = 32 + fields.length * 32 + 1;
  const totalLen = headerLen + features.length * recordLen + 1;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);

  const now = new Date();
  view.setUint8(0, 0x03); // dBASE III
  view.setUint8(1, now.getUTCFullYear() - 1900);
  view.setUint8(2, now.getUTCMonth() + 1);
  view.setUint8(3, now.getUTCDate());
  view.setUint32(4, features.length, true);
  view.setUint16(8, headerLen, true);
  view.setUint16(10, recordLen, true);

  let fieldOffset = 32;
  for (const f of fields) {
    writeDbfString(view, fieldOffset, f.name, 11);
    view.setUint8(fieldOffset + 11, 0x43); // 'C' character
    view.setUint8(fieldOffset + 16, f.length);
    fieldOffset += 32;
  }
  view.setUint8(fieldOffset, 0x0d); // Header terminator

  let recOffset = headerLen;
  for (const feat of features) {
    view.setUint8(recOffset, 0x20); // Not deleted
    recOffset += 1;
    writeDbfString(view, recOffset, feat.properties.id ?? '', 24);
    recOffset += 24;
    writeDbfString(view, recOffset, feat.properties.name ?? '', 64);
    recOffset += 64;
    writeDbfString(view, recOffset, feat.properties.category ?? '', 24);
    recOffset += 24;
    writeDbfString(view, recOffset, feat.properties.city ?? '', 32);
    recOffset += 32;
    writeDbfString(view, recOffset, feat.properties.province ?? '', 32);
    recOffset += 32;
  }
  view.setUint8(recOffset, 0x1a); // EOF
  return new Uint8Array(buf);
}

/**
 * Real ESRI Shapefile binary ZIP encoder (.shp, .shx, .dbf, .prj) for Point features.
 * Directly readable by QGIS, ArcGIS, GDAL/ogr2ogr, and PostGIS shp2pgsql.
 */
export function buildPointShapefileZip(
  features: GeoFeature<GeoJSON.Point>[],
  layerName = 'nusaspasial_pois'
): Uint8Array {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const f of features) {
    const [x, y] = f.geometry.coordinates;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    minX = minY = maxX = maxY = 0;
  }

  // Each point record = 8-byte header + 20-byte point content = 28 bytes (14 16-bit words)
  const shpByteLen = 100 + features.length * 28;
  const shxByteLen = 100 + features.length * 8;

  const shpBuf = new ArrayBuffer(shpByteLen);
  const shpView = new DataView(shpBuf);
  const shxBuf = new ArrayBuffer(shxByteLen);
  const shxView = new DataView(shxBuf);

  const writeHeader = (view: DataView, byteLen: number) => {
    view.setInt32(0, 9994, false); // Big-endian file code
    view.setInt32(24, byteLen / 2, false); // Length in 16-bit words
    view.setInt32(28, 1000, true); // Little-endian version
    view.setInt32(32, 1, true); // Shape Type 1 = Point
    view.setFloat64(36, minX, true);
    view.setFloat64(44, minY, true);
    view.setFloat64(52, maxX, true);
    view.setFloat64(60, maxY, true);
  };

  writeHeader(shpView, shpByteLen);
  writeHeader(shxView, shxByteLen);

  let shpOffset = 100;
  let shxOffset = 100;

  features.forEach((f, idx) => {
    const [x, y] = f.geometry.coordinates;
    // Index entry
    shxView.setInt32(shxOffset, shpOffset / 2, false);
    shxView.setInt32(shxOffset + 4, 10, false); // Content length = 20 bytes = 10 words
    shxOffset += 8;

    // Shape record header
    shpView.setInt32(shpOffset, idx + 1, false);
    shpView.setInt32(shpOffset + 4, 10, false);
    // Point content
    shpView.setInt32(shpOffset + 8, 1, true); // Point shape type
    shpView.setFloat64(shpOffset + 12, x, true);
    shpView.setFloat64(shpOffset + 20, y, true);
    shpOffset += 28;
  });

  const dbf = buildDbf(features);

  return zipSync({
    [`${layerName}.shp`]: new Uint8Array(shpBuf),
    [`${layerName}.shx`]: new Uint8Array(shxBuf),
    [`${layerName}.dbf`]: dbf,
    [`${layerName}.prj`]: strToU8(WGS84_PRJ),
  });
}
