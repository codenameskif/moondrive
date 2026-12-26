import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  encodeSpeedCamerasBinary,
  mergeUniqueCameras,
  parseSpeedCamerasBinary,
  queryIndexInBox,
  querySpeedCamerasInBox,
  querySpeedCamerasNear,
  setSpeedCamerasIndex,
} from './speedCamerasIndex';
import { collectVisibleOsmHazards, findClosestAheadCamera } from './mapNavigation';
import type { OsmHazardPoint } from './osmRoadData';

describe('speedCamerasIndex (HCAM v1 binary format)', () => {
  afterEach(() => {
    setSpeedCamerasIndex(null, null);
  });

  it('round-trips encode/parse with sorted delta latitudes, direction, and red-light flags', () => {
    const encoded = encodeSpeedCamerasBinary([
      { lat: 55.7558, lon: 37.6173, directionDeg: 185, isRedLight: true },
      { lat: 43.2389, lon: 76.8897 },
      { lat: -33.8688, lon: 151.2093, directionDeg: 359.6, isRedLight: false },
    ]);

    const parsed = parseSpeedCamerasBinary(encoded);
    expect(parsed.count).toBe(3);
    expect(parsed.redLightCount).toBe(1);
    expect(parsed.directedCount).toBe(2);

    // Sorted south-to-north
    expect(parsed.latE5[0]).toBe(-3386880);
    expect(parsed.dir[0]).toBe(0); // 359.6 rounds to 360 -> 0
    expect(parsed.latE5[1]).toBe(4323890);
    expect(parsed.dir[1]).toBe(-1);
    expect(parsed.what[1]).toBe(0);
    expect(parsed.latE5[2]).toBe(5575580);
    expect(parsed.lonE5[2]).toBe(3761730);
    expect(parsed.dir[2]).toBe(185);
    expect(parsed.what[2]).toBe(1);
  });

  it('rejects invalid header magic, wrong version, and truncated buffers', () => {
    expect(() => parseSpeedCamerasBinary(new Uint8Array([1, 2, 3]))).toThrow();
    const valid = encodeSpeedCamerasBinary([{ lat: 55.75, lon: 37.61 }]);
    const badMagic = valid.slice();
    badMagic[0] = 0x58;
    expect(() => parseSpeedCamerasBinary(badMagic)).toThrow();

    const badVersion = valid.slice();
    badVersion[4] = 2;
    expect(() => parseSpeedCamerasBinary(badVersion)).toThrow();

    expect(() => parseSpeedCamerasBinary(valid.slice(0, valid.length - 1))).toThrow();
  });

  it('parses the real bundled cameras-world.bin.gz archive accurately', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/cameras-world.bin.gz');
    const gz = fs.readFileSync(filePath);
    const raw = zlib.gunzipSync(gz);
    const parsed = parseSpeedCamerasBinary(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));

    expect(parsed.count).toBeGreaterThan(50_000);
    expect(parsed.redLightCount).toBeGreaterThan(1_000);
    expect(parsed.directedCount).toBeGreaterThan(5_000);

    const almaty = queryIndexInBox(parsed, 43.1, 76.7, 43.4, 77.1, 500);
    const moscow = queryIndexInBox(parsed, 55.5, 37.3, 56.0, 37.9, 2000);
    expect(almaty.length).toBeGreaterThan(50);
    expect(moscow.length).toBeGreaterThan(500);
  });

  it('deduplicates binary cameras against Overpass records and enriches metadata', () => {
    const overpassCam: OsmHazardPoint = {
      id: 'node:1',
      kind: 'camera',
      lat: 43.2389,
      lon: 76.8897,
      maxspeed: 60,
      name: 'Сергек',
    };
    const indexSame: OsmHazardPoint = {
      id: 'hcam:4323895:7688970', // ~5m away
      kind: 'camera',
      lat: 43.23895,
      lon: 76.8897,
      maxspeed: null,
      name: 'Камера красного света',
      directionDeg: 90,
      isRedLight: true,
    };
    const indexOther: OsmHazardPoint = {
      id: 'hcam:4324200:7689200',
      kind: 'camera',
      lat: 43.242,
      lon: 76.892,
      maxspeed: null,
      name: null,
    };

    const merged = mergeUniqueCameras([overpassCam], [indexSame, indexOther], 22);
    expect(merged).toHaveLength(2);
    expect(merged[0].maxspeed).toBe(60);
    expect(merged[0].isRedLight).toBe(true);
    expect(merged[0].directionDeg).toBe(90);
    expect(merged[1].id).toBe(indexOther.id);
  });

  it('surfaces binary index cameras in collectVisibleOsmHazards and findClosestAheadCamera without Overpass tiles', () => {
    const parsed = parseSpeedCamerasBinary(
      encodeSpeedCamerasBinary([
        { lat: 43.2408, lon: 76.8897, directionDeg: 0, isRedLight: true }, // ~210m north
        { lat: 43.255, lon: 76.92, directionDeg: 90, isRedLight: false }, // far away
      ]),
    );
    setSpeedCamerasIndex(parsed);

    const visible = collectVisibleOsmHazards(43.2389, 76.8897, 50);
    expect(visible.some((h) => h.isRedLight === true)).toBe(true);

    const box = querySpeedCamerasInBox(43.235, 76.885, 43.245, 76.895);
    expect(box).toHaveLength(1);

    const near = querySpeedCamerasNear(43.2389, 76.8897, 300);
    expect(near).toHaveLength(1);

    const ahead = findClosestAheadCamera(43.2389, 76.8897, 0, 500);
    expect(ahead).not.toBeNull();
    expect(ahead?.hazard.isRedLight).toBe(true);
    expect(ahead?.distanceM).toBeGreaterThan(150);
    expect(ahead?.distanceM).toBeLessThan(260);
  });
});
