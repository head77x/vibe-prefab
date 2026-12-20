// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { distance, LocationSensor } from "./index.js";

/** A stand-in geolocation that reports the positions it is given. */
function fakeGeo() {
  let watcher: ((p: unknown) => void) | null = null;
  const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude, accuracy: 5, altitude: null, heading: null, speed: null }, timestamp: 1 });
  return {
    move: (lat: number, lon: number) => watcher?.(at(lat, lon)),
    cleared: 0,
    watchPosition(ok: (p: unknown) => void) {
      watcher = ok;
      return 7;
    },
    clearWatch(this: { cleared: number }, id: number) {
      if (id === 7) this.cleared += 1;
    },
    getCurrentPosition(ok: (p: unknown) => void) {
      ok(at(37.5665, 126.978));
    },
  };
}

test("location-sensor: distance between points", () => {
  assert.ok(Math.abs(distance({ latitude: 37.5665, longitude: 126.978 }, { latitude: 35.1796, longitude: 129.0756 }) - 325000) < 5000);
});

test("location-sensor: reports moves of at least Distance meters while active", async () => {
  const geo = fakeGeo();
  const t = createTestProgram([{ id: "gps", components: [{ key: "sensor", type: LocationSensor, props: { geolocation: geo, distance: 100, onLocationChanged: PROBE } }] }]);
  const GPS = { thing: "gps", component: "sensor" };
  await t.request(GPS, "setActive", { active: true });
  geo.move(37.5665, 126.978);
  geo.move(37.5666, 126.978); // about 11 m: too small
  geo.move(37.57, 126.978); // about 390 m
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onLocationChanged").map((p) => p.latitude), [37.5665, 37.57]);
  await t.request(GPS, "setActive", { active: false });
  assert.equal(geo.cleared, 1);
  await t.request(GPS, "getLocation", { reply: t.replyTo("once") });
  assert.equal(t.payloads("once")[0]?.longitude, 126.978);
});
