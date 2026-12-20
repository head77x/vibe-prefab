// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

type GeoPosition = { coords: { latitude: number; longitude: number; accuracy: number; altitude: number | null; heading: number | null; speed: number | null }; timestamp: number };
type GeoError = { message: string; code?: number };
type Geolocation = {
  watchPosition(ok: (p: GeoPosition) => void, fail: (e: GeoError) => void, options?: object): number;
  clearWatch(id: number): void;
  getCurrentPosition(ok: (p: GeoPosition) => void, fail: (e: GeoError) => void, options?: object): void;
};

const toPayload = (p: GeoPosition) => ({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, altitude: p.coords.altitude, heading: p.coords.heading, speed: p.coords.speed, timestamp: p.timestamp });

/** Distance in meters between two points on Earth (haversine). */
export function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/**
 * Where the device is (FireMonkey's TLocationSensor), from the platform's geolocation. While active it
 * reports every move of at least `distance` meters (Distance) through onLocationChanged. The page must be
 * allowed to know the location; a refusal comes through onError.
 *
 * @platform browser
 * @tags fmx, sensor
 */
export class LocationSensor extends Component {
  /** Report locations (Active). */
  active = false;
  /** Smallest move in meters that is reported (Distance); 0 reports every reading. */
  distance = 0;
  /** Ask for the most precise position (Accuracy). */
  highAccuracy = false;
  /** The platform's geolocation; null means navigator.geolocation. */
  geolocation: Geolocation | null = null;
  /** { sender, latitude, longitude, accuracy, altitude, heading, speed, timestamp }. */
  onLocationChanged: Handler | null = null;
  /** { sender, error }. */
  onError: Handler | null = null;

  #watch: number | null = null;
  #last: { latitude: number; longitude: number } | null = null;

  start(): void {
    if (this.active) this.#begin();
  }

  destroy(): void {
    this.#end();
  }

  setActive({ active }: { active: boolean }): void {
    this.active = active;
    if (active) this.#begin();
    else this.#end();
  }

  /**
   * Read the location once.
   * @replies latitude: number - Degrees.
   * @replies longitude: number - Degrees.
   * @replies accuracy: number - Meters.
   */
  getLocation({ reply }: { reply?: Reply }): void {
    const geo = this.#geo();
    if (!geo) return this.reply(reply, { error: "this platform has no location" });
    this.defer(
      new Promise<void>((resolve) =>
        geo.getCurrentPosition(
          (p) => (this.reply(reply, toPayload(p)), resolve()),
          (e) => (this.reply(reply, { error: e.message }), resolve()),
          { enableHighAccuracy: this.highAccuracy },
        ),
      ),
    );
  }

  #begin(): void {
    if (this.#watch !== null) return;
    const geo = this.#geo();
    if (!geo) return fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error: "this platform has no location" });
    this.#watch = geo.watchPosition(
      (p) => {
        const here = { latitude: p.coords.latitude, longitude: p.coords.longitude };
        if (this.#last && this.distance > 0 && distance(this.#last, here) < this.distance) return;
        this.#last = here;
        fire((to, a, q) => this.send(to, a, q), this.onLocationChanged, "onLocationChanged", { sender: this.thingId, ...toPayload(p) });
      },
      (e) => fire((to, a, q) => this.send(to, a, q), this.onError, "onError", { sender: this.thingId, error: e.message }),
      { enableHighAccuracy: this.highAccuracy },
    );
  }

  #end(): void {
    if (this.#watch !== null) this.#geo()?.clearWatch(this.#watch);
    this.#watch = null;
    this.#last = null;
  }

  #geo(): Geolocation | null {
    return this.geolocation ?? ((globalThis as { navigator?: { geolocation?: Geolocation } }).navigator?.geolocation ?? null);
  }
}

export default LocationSensor;
