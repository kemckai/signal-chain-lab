/**
 * SignalChainLabBridgeClient — WebSocket client talking to the local Ableton bridge
 * via Lens Studio InternetModule.
 *
 * Protocol:
 *   Bridge -> Lens: {"type":"hello","server":"scl-bridge"}
 *   Lens -> Bridge: {"type":"state","chain":["wah","fuzz","delay"],
 *                    "active":{"wah":bool,"fuzz":bool,"delay":bool},
 *                    "params":{"wah":{"pos":0..1,"intensity":0..1},
 *                              "fuzz":{"intensity":0..1},
 *                              "delay":{"intensity":0..1,"time":0..1,"feedback":0..1,"mix":0..1}}}
 */

import { PedalId } from "./SignalChainLabAssetManifest";
import { ChainSnapshot } from "./SignalChainLabState";

const THROTTLE_SEC = 1 / 30;

function toBridgeId(id: PedalId): string {
    if (id === "Wah") {
        return "wah";
    }
    if (id === "FuzzWar") {
        return "fuzz";
    }
    return "delay";
}

@component
export class SignalChainLabBridgeClient extends BaseScriptComponent {
    @input
    @allowUndefined
    internetModule!: InternetModule;

    @input
    bridgeUrl: string = "ws://127.0.0.1:8765";

    @input
    reconnectIntervalSec: number = 2.0;

    private socket: WebSocket | null = null;
    private connected: boolean = false;
    private connecting: boolean = false;
    private nextReconnectAt: number = 0;
    private lastSentAt: number = -10;
    private pendingSnapshot: ChainSnapshot | null = null;
    private latestSnapshot: ChainSnapshot | null = null;
    private onStatusChanged: ((connected: boolean) => void) | null = null;
    private resolvedModule: InternetModule | null = null;

    onAwake(): void {
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    }

    setStatusListener(listener: (connected: boolean) => void): void {
        this.onStatusChanged = listener;
        listener(this.connected);
    }

    isConnected(): boolean {
        return this.connected;
    }

    sendState(snapshot: ChainSnapshot, immediate: boolean = false): void {
        this.latestSnapshot = snapshot;
        if (!this.connected || !this.socket) {
            this.pendingSnapshot = snapshot;
            return;
        }
        const now = getTime();
        if (immediate || now - this.lastSentAt >= THROTTLE_SEC) {
            this.transmit(snapshot);
            this.pendingSnapshot = null;
            this.lastSentAt = now;
        } else {
            this.pendingSnapshot = snapshot;
        }
    }

    private onStart(): void {
        this.resolvedModule = this.resolveInternetModule();
        if (!this.resolvedModule) {
            print("[SignalChainLabBridge] InternetModule unavailable; bridge client idle.");
            return;
        }
        this.connect();
    }

    private onUpdate(): void {
        const now = getTime();
        if (this.connected && this.pendingSnapshot && now - this.lastSentAt >= THROTTLE_SEC) {
            this.transmit(this.pendingSnapshot);
            this.pendingSnapshot = null;
            this.lastSentAt = now;
        }
        if (!this.connected && !this.connecting && this.resolvedModule && now >= this.nextReconnectAt) {
            this.connect();
        }
    }

    private resolveInternetModule(): InternetModule | null {
        if (this.internetModule && !isNull(this.internetModule)) {
            return this.internetModule;
        }
        try {
            const mod = require("LensStudio:InternetModule") as InternetModule;
            if (mod && !isNull(mod)) {
                return mod;
            }
        } catch (e) {
            print("[SignalChainLabBridge] require LensStudio:InternetModule failed: " + e);
        }
        return null;
    }

    private connect(): void {
        if (!this.resolvedModule || !this.bridgeUrl) {
            return;
        }
        this.connecting = true;
        try {
            const ws = this.resolvedModule.createWebSocket(this.bridgeUrl);
            this.socket = ws;
            ws.onopen = () => {
                this.connecting = false;
                this.setConnected(true);
                print("[SignalChainLabBridge] Connected to " + this.bridgeUrl);
                if (this.latestSnapshot) {
                    this.transmit(this.latestSnapshot);
                    this.lastSentAt = getTime();
                    this.pendingSnapshot = null;
                }
            };
            ws.onmessage = (event: WebSocketMessageEvent) => {
                const raw = typeof event.data === "string" ? event.data : "";
                if (!raw) {
                    return;
                }
                try {
                    const msg = JSON.parse(raw);
                    if (msg && msg.type === "hello" && msg.server === "scl-bridge") {
                        print("[SignalChainLabBridge] Handshake received from scl-bridge");
                        this.setConnected(true);
                        if (this.latestSnapshot) {
                            this.transmit(this.latestSnapshot);
                            this.lastSentAt = getTime();
                            this.pendingSnapshot = null;
                        }
                    }
                } catch (_e) {
                    // ignore non-JSON frames
                }
            };
            ws.onerror = () => {
                this.connecting = false;
                this.setConnected(false);
                this.scheduleReconnect();
            };
            ws.onclose = () => {
                this.connecting = false;
                this.socket = null;
                this.setConnected(false);
                this.scheduleReconnect();
            };
        } catch (e) {
            this.connecting = false;
            this.socket = null;
            this.setConnected(false);
            this.scheduleReconnect();
            print("[SignalChainLabBridge] Connect failed: " + e);
        }
    }

    private scheduleReconnect(): void {
        const interval = this.reconnectIntervalSec > 0.25 ? this.reconnectIntervalSec : 2.0;
        this.nextReconnectAt = getTime() + interval;
    }

    private setConnected(state: boolean): void {
        if (this.connected === state) {
            return;
        }
        this.connected = state;
        if (this.onStatusChanged) {
            this.onStatusChanged(state);
        }
    }

    private transmit(snapshot: ChainSnapshot): void {
        if (!this.socket || !this.connected) {
            return;
        }
        const wahInt = Math.max(0, Math.min(1, snapshot.pedals.Wah.intensity / 100));
        const fuzzInt = Math.max(0, Math.min(1, snapshot.pedals.FuzzWar.intensity / 100));
        const delayInt = Math.max(0, Math.min(1, snapshot.pedals.MomentaryDelay.intensity / 100));

        const payload = {
            type: "state",
            chain: snapshot.order.map(toBridgeId),
            active: {
                wah: snapshot.pedals.Wah.active,
                fuzz: snapshot.pedals.FuzzWar.active,
                delay: snapshot.pedals.MomentaryDelay.active,
            },
            params: {
                wah: {
                    pos: wahInt,
                    intensity: wahInt,
                },
                fuzz: {
                    intensity: fuzzInt,
                },
                delay: {
                    intensity: delayInt,
                    time: 0.32,
                    feedback: 0.42,
                    mix: delayInt,
                },
            },
        };
        try {
            this.socket.send(JSON.stringify(payload));
        } catch (e) {
            print("[SignalChainLabBridge] Send error: " + e);
            this.setConnected(false);
            this.scheduleReconnect();
        }
    }
}
