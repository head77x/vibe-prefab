// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** The parts of a ServiceWorker this component uses. */
export type WorkerLike = { state: string; postMessage(message: unknown): void; addEventListener(type: "statechange", listener: () => void): void };
/** The parts of a ServiceWorkerRegistration this component uses. */
export type RegistrationLike = {
  installing: WorkerLike | null;
  waiting: WorkerLike | null;
  active: WorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(type: "updatefound", listener: () => void): void;
};
/** The parts of navigator.serviceWorker this component uses. */
export type ServiceWorkerContainerLike = {
  controller: unknown;
  register(scriptURL: string): Promise<RegistrationLike>;
  addEventListener(type: "controllerchange", listener: () => void): void;
};
/** The deferred install prompt (beforeinstallprompt) in browsers that offer one. */
export type InstallPromptLike = { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };
/** The page: its protocol, a reload, and its events. */
export type PageLike = {
  location: { protocol: string; reload(): void };
  addEventListener(type: "beforeinstallprompt" | "appinstalled", listener: (event: { preventDefault(): void } & Partial<InstallPromptLike>) => void): void;
};

/** Where the shell stands. */
export type ShellStatus = {
  /** Service Workers can run here (a page over http or https in a browser that has them). */
  supported: boolean;
  /** Why not, when unsupported. */
  reason?: string;
  /** A worker is active, so the app's files are cached and the page opens offline. */
  offlineReady: boolean;
  /** A newer build has installed and waits for applyUpdate. */
  updateReady: boolean;
  /** The browser offers to install the page as an app (install). */
  installable: boolean;
};

/**
 * Makes a page open without a network. It registers the Service Worker an offline build ships beside its HTML
 * (sw.js; see tools/single-html.mjs), which keeps the app's files cached, and reports how that stands: offline
 * ready, a newer build waiting (applyUpdate switches to it and reloads the page), and whether the browser offers
 * to install the page as an app (install). Service Workers need a page over http or https; opened from file://
 * it reports supported: false and does nothing, since the HTML is already a local file there.
 *
 * @platform browser
 * @tags offline, pwa
 */
export class OfflineShell extends Component {
  /** The worker script, relative to the page. */
  scriptURL = "sw.js";
  /** Reload the page when applyUpdate has switched to the newer build. */
  reloadOnUpdate = true;
  /** Sent whenever the status changes: { sender, supported, reason?, offlineReady, updateReady, installable }. */
  onStatus: Handler | null = null;
  /** navigator.serviceWorker; null means the browser's. Tests pass a fake. */
  serviceWorker: ServiceWorkerContainerLike | null = null;
  /** The page (location and events); null means the browser's window. Tests pass a fake. */
  page: PageLike | null = null;

  #status: ShellStatus = { supported: false, offlineReady: false, updateReady: false, installable: false };
  #registration: RegistrationLike | null = null;
  #prompt: InstallPromptLike | null = null;
  #switching = false;

  start(): void {
    const page = this.page ?? ((globalThis as unknown as { window?: PageLike }).window ?? null);
    const container = this.serviceWorker ?? ((globalThis as unknown as { navigator?: { serviceWorker?: ServiceWorkerContainerLike } }).navigator?.serviceWorker ?? null);
    if (!page || !/^https?:$/.test(page.location.protocol)) return this.#set({ supported: false, reason: "Service Workers need a page served over http or https." });
    if (!container) return this.#set({ supported: false, reason: "This browser has no Service Workers." });
    page.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.#prompt = event as unknown as InstallPromptLike;
      this.#set({ installable: true });
    });
    page.addEventListener("appinstalled", () => {
      this.#prompt = null;
      this.#set({ installable: false });
    });
    container.addEventListener("controllerchange", () => {
      if (this.#switching && this.reloadOnUpdate) page.location.reload();
    });
    this.#set({ supported: true });
    this.defer(
      container.register(this.scriptURL).then(
        (registration) => this.#watch(registration, container),
        (failure: unknown) => this.#set({ supported: false, reason: `The Service Worker did not register: ${failure instanceof Error ? failure.message : String(failure)}` }),
      ),
    );
  }

  /**
   * Answer where the shell stands.
   * @replies supported: boolean - Service Workers can run here.
   * @replies reason: string - Why not, when unsupported.
   * @replies offlineReady: boolean - The app's files are cached; the page opens offline.
   * @replies updateReady: boolean - A newer build waits for applyUpdate.
   * @replies installable: boolean - The browser offers to install the page as an app.
   */
  getStatus({ reply }: { reply?: Reply }): void {
    this.reply(reply, { ...this.#status });
  }

  /** Ask the server for a newer build now (browsers also check on their own). */
  checkForUpdate(): void {
    if (this.#registration) this.defer(this.#registration.update().catch(() => undefined));
  }

  /** Switch to the newer build that waits; the page reloads into it when reloadOnUpdate is true. */
  applyUpdate(): void {
    const waiting = this.#registration?.waiting;
    if (!waiting) return;
    this.#switching = true;
    waiting.postMessage({ type: "skip-waiting" });
  }

  /**
   * Show the browser's install prompt, when it offers one.
   * @replies outcome: string - "accepted" or "dismissed".
   * @replies error: string - Set instead when the browser offers no install prompt now.
   */
  install({ reply }: { reply?: Reply }): void {
    const prompt = this.#prompt;
    if (!prompt) return this.reply(reply, { error: "The browser offers no install prompt now." });
    this.#prompt = null;
    this.#set({ installable: false });
    this.defer(
      prompt
        .prompt()
        .then(() => prompt.userChoice)
        .then(
          (choice) => this.reply(reply, { outcome: choice.outcome }),
          (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
        ),
    );
  }

  #watch(registration: RegistrationLike, container: ServiceWorkerContainerLike): void {
    this.#registration = registration;
    const track = (worker: WorkerLike | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => this.#refresh(container));
    };
    track(registration.installing);
    track(registration.waiting);
    track(registration.active);
    registration.addEventListener("updatefound", () => {
      track(registration.installing);
      this.#refresh(container);
    });
    this.#refresh(container);
  }

  #refresh(container: ServiceWorkerContainerLike): void {
    const r = this.#registration;
    if (!r) return;
    this.#set({ offlineReady: r.active?.state === "activated" || r.active?.state === "activating", updateReady: r.waiting !== null && container.controller !== null });
  }

  #set(change: Partial<ShellStatus>): void {
    const next = { ...this.#status, ...change };
    if (!("reason" in change) && next.supported) delete next.reason;
    if (JSON.stringify(next) === JSON.stringify(this.#status)) return;
    this.#status = next;
    fire((to, a, p) => this.send(to, a, p), this.onStatus, "onStatus", { sender: this.thingId, ...next });
  }
}

export default OfflineShell;
