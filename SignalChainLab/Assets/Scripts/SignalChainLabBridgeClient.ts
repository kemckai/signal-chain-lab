/**
 * SignalChainLabBridgeClient — WebSocket client talking to the local Ableton bridge
 * via Lens Studio InternetModule.
 *
 * Protocol:
 *   Lens -> Bridge: {"type":"auth","token":"<pairing code>"} (first message)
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


export interface BridgeAudioFrame {
    level: number;
    peak: number;
    peaks: number[];
    bands: number[];
    receivedAt: number;
    sequence: number;
}

function finiteNumber(v: any): boolean {
    return typeof v === "number" && isFinite(v);
}

function validArray(v: any, length: number, min: number, max: number): boolean {
    if (!Array.isArray(v) || v.length !== length) {
        return false;
    }
    for (let i = 0; i < length; i++) {
        if (!finiteNumber(v[i]) || v[i] < min || v[i] > max) {
            return false;
        }
    }
    return true;
}

@component
export class SignalChainLabBridgeClient extends BaseScriptComponent {
    @input
    @allowUndefined
    internetModule!: InternetModule;

    @input
    bridgeUrl: string = "wss://apps.eugenekite.com/signal-chain-bridge/ws";

    // Leave empty in published builds so each user enters their own pairing code.
    @input
    bridgeToken: string = "";

    @input
    reconnectIntervalSec: number = 2.0;


    private static latestAudio: BridgeAudioFrame | null = null;
    private static audioSequence: number = 0;

    /** Latest valid audio frame, or null if none arrived within the last 0.5 seconds. */
    static getFreshAudio(): BridgeAudioFrame | null {
        const a = SignalChainLabBridgeClient.latestAudio;
        if (!a) {
            return null;
        }
        const age = getTime() - a.receivedAt;
        return age >= 0 && age <= 0.5 ? a : null;
    }

    static acceptAudioMessage(msg: any): boolean {
        if (!msg || typeof msg !== "object" || msg.type !== "audio") {
            return false;
        }
        if (!finiteNumber(msg.level) || !validArray(msg.peaks, 64, -1, 1)) {
            return false;
        }
        const hasBands = msg.bands !== undefined;
        const hasPeak = msg.peak !== undefined;
        if (hasBands && !validArray(msg.bands, 32, 0, 1)) {
            return false;
        }
        if (hasPeak && !finiteNumber(msg.peak)) {
            return false;
        }
        const clamp = (v: number): number => Math.max(0, Math.min(1, v));
        const peaks: number[] = msg.peaks.slice();
        let maxPeak = 0;
        for (let i = 0; i < peaks.length; i++) {
            maxPeak = Math.max(maxPeak, Math.abs(peaks[i]));
        }
        const level = clamp(msg.level);
        let bands: number[];
        if (hasBands) {
            bands = msg.bands.slice();
        } else {
            // Compatibility with audio messages that only contain level and peaks.
            bands = [];
            for (let k = 0; k < 32; k++) {
                bands.push(clamp(Math.abs(peaks[k * 2]) * 0.5 + level * 0.5));
            }
        }
        SignalChainLabBridgeClient.latestAudio = {
            level: level,
            peak: hasPeak ? clamp(msg.peak) : maxPeak,
            peaks: peaks,
            bands: bands,
            receivedAt: getTime(),
            sequence: ++SignalChainLabBridgeClient.audioSequence,
        };
        return true;
    }

    private socket: WebSocket | null = null;
    private connected: boolean = false;
    private connecting: boolean = false;
    private sentInitialOnSocket: boolean = false;
    private nextReconnectAt: number = 0;
    private lastSentAt: number = -10;
    private pendingSnapshot: ChainSnapshot | null = null;
    private latestSnapshot: ChainSnapshot | null = null;
    private onStatusChanged: ((connected: boolean) => void) | null = null;
    private resolvedModule: InternetModule | null = null;
    private active: boolean = false;
    private started: boolean = false;
    private savedToken: string = "";
    private savedUrl: string = "";
    private pairingBlocked: boolean = false;
    private keyboardOpen: boolean = false;
    private pairingListener: ((message: string) => void) | null = null;
    private static readonly TOKEN_KEY = "signalChainLab.bridgeToken";
    private static readonly URL_KEY = "signalChainLab.bridgeUrl";

    onAwake(): void {
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
        this.createEvent("OnDestroyEvent").bind(() => this.onDestroy());
    }

    setPairingListener(listener: (message: string) => void): void {
        this.pairingListener = listener;
    }

    /** Only Live mode opens a connection to the bridge. */
    setActive(active: boolean): void {
        if (this.active === active) {
            return;
        }
        this.active = active;
        if (!active) {
            this.closeSocket();
            this.pendingSnapshot = null;
            this.setConnected(false);
            SignalChainLabBridgeClient.latestAudio = null;
            if (this.keyboardOpen) {
                this.keyboardOpen = false;
                try {
                    global.textInputSystem.dismissKeyboard();
                } catch (_e) {
                    // Keyboard may be unavailable.
                }
            }
            this.notifyPairing("");
            return;
        }
        if (this.started) {
            this.beginLive();
        }
    }

    private notifyPairing(message: string): void {
        if (this.pairingListener) {
            this.pairingListener(message);
        }
    }

    private token(): string {
        return (this.savedToken || this.bridgeToken || "").trim();
    }

    private url(): string {
        return (this.savedUrl || this.bridgeUrl || "").trim();
    }

    private beginLive(): void {
        this.resolvedModule = this.resolveInternetModule();
        if (!this.resolvedModule) {
            this.notifyPairing("Live connection unavailable");
            return;
        }
        if (!this.token() || this.pairingBlocked) {
            this.requestPairing();
            return;
        }
        this.connect();
    }

    /** Accepts a pairing code, or "<wss URL> <pairing code>" for another bridge. */
    private requestPairing(): void {
        if (!this.active || this.keyboardOpen) {
            return;
        }
        this.notifyPairing("Enter your bridge pairing code");
        let entered = "";
        let finished = false;
        const finish = () => {
            if (finished) {
                return;
            }
            finished = true;
            this.keyboardOpen = false;
            if (!this.active) {
                return;
            }
            const parts = entered.trim().split(/\s+/);
            let url = "";
            let token = parts[0] || "";
            if (parts.length === 2 && parts[0].indexOf("wss://") === 0) {
                url = parts[0];
                token = parts[1];
            } else if (parts.length !== 1) {
                token = "";
            }
            if (!token) {
                this.notifyPairing("Not paired. Switch to Demo and back to Live to retry.");
                return;
            }
            this.savedToken = token;
            this.savedUrl = url;
            this.pairingBlocked = false;
            this.notifyPairing("");
            this.connect();
        };
        try {
            try {
                require("LensStudio:TextInputModule");
            } catch (_e) {
                // The keyboard can still be requested directly.
            }
            const options = new TextInputSystem.KeyboardOptions();
            options.initialText = "";
            options.keyboardType = TextInputSystem.KeyboardType.Text;
            options.onTextChanged = (text: string) => {
                entered = text;
            };
            options.onReturnKeyPressed = () => {
                finish();
                try {
                    global.textInputSystem.dismissKeyboard();
                } catch (_e) {
                    // Already dismissed.
                }
            };
            options.onKeyboardStateChanged = (open: boolean) => {
                if (!open) {
                    finish();
                }
            };
            options.onError = () => {
                finished = true;
                this.keyboardOpen = false;
                this.notifyPairing("Could not open the keyboard for pairing");
            };
            this.keyboardOpen = true;
            global.textInputSystem.requestKeyboard(options);
        } catch (_e) {
            this.keyboardOpen = false;
            this.notifyPairing("Set a pairing code in the bridge settings");
        }
    }

    private savePairing(): void {
        try {
            const store = global.persistentStorageSystem.store;
            store.putString(SignalChainLabBridgeClient.TOKEN_KEY, this.savedToken);
            store.putString(SignalChainLabBridgeClient.URL_KEY, this.savedUrl);
        } catch (_e) {
            // Pairing still works for this session.
        }
    }

    setStatusListener(listener: (connected: boolean) => void): void {
        this.onStatusChanged = listener;
        listener(this.connected);
    }

    isConnected(): boolean {
        return this.connected;
    }

    sendState(snapshot: ChainSnapshot, immediate: boolean = false): void {
        if (!this.active) {
            return;
        }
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
        try {
            const store = global.persistentStorageSystem.store;
            this.savedToken = store.getString(SignalChainLabBridgeClient.TOKEN_KEY) || "";
            this.savedUrl = store.getString(SignalChainLabBridgeClient.URL_KEY) || "";
        } catch (_e) {
            this.savedToken = "";
            this.savedUrl = "";
        }
        this.started = true;
        if (this.active) {
            this.beginLive();
        }
    }

    private onUpdate(): void {
        if (!this.active || this.pairingBlocked) {
            return;
        }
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

    private onDestroy(): void {
        this.active = false;
        this.closeSocket();
        this.setConnected(false);
    }

    private closeSocket(): void {
        const ws = this.socket;
        this.socket = null;
        this.connecting = false;
        this.sentInitialOnSocket = false;
        if (!ws) {
            return;
        }
        try {
            ws.close();
        } catch (_e) {
            // ignore errors when closing an already-dead socket
        }
    }

    private connect(): void {
        const url = this.url();
        const token = this.token();
        if (!this.active || !this.resolvedModule || !url || !token || this.pairingBlocked) {
            return;
        }
        if (url.indexOf("wss://") !== 0) {
            this.pairingBlocked = true;
            this.notifyPairing("Live mode requires a secure wss:// address");
            return;
        }
        this.closeSocket();
        this.connecting = true;
        try {
            const ws = this.resolvedModule.createWebSocket(url);
            this.socket = ws;
            ws.onopen = () => {
                if (this.socket !== ws || !this.active) {
                    return;
                }
                try {
                    ws.send(JSON.stringify({ type: "auth", token: token }));
                } catch (_e) {
                    this.closeSocket();
                    this.setConnected(false);
                    this.scheduleReconnect();
                }
            };
            ws.onmessage = (event: WebSocketMessageEvent) => {
                if (this.socket !== ws || !this.active) {
                    return;
                }
                const raw = typeof event.data === "string" ? event.data : "";
                if (!raw) {
                    return;
                }
                try {
                    const msg = JSON.parse(raw);
                    if (msg && msg.type === "auth_error") {
                        this.pairingBlocked = true;
                        this.savedToken = "";
                        this.savedUrl = "";
                        this.savePairing();
                        this.closeSocket();
                        this.setConnected(false);
                        this.notifyPairing("Pairing code rejected. Switch to Demo and back to Live to retry.");
                        return;
                    }
                    if (msg && msg.type === "audio") {
                        if (this.connected) {
                            SignalChainLabBridgeClient.acceptAudioMessage(msg);
                        }
                        return;
                    }
                    if (msg && msg.type === "hello" && msg.server === "scl-bridge") {
                        this.connecting = false;
                        this.setConnected(true);
                        this.savePairing();
                        this.notifyPairing("");
                        if (!this.sentInitialOnSocket && this.latestSnapshot) {
                            this.transmit(this.latestSnapshot);
                            this.lastSentAt = getTime();
                            this.pendingSnapshot = null;
                            this.sentInitialOnSocket = true;
                        }
                    }
                } catch (_e) {
                    // Ignore malformed messages.
                }
            };
            ws.onerror = () => {
                if (this.socket !== ws) {
                    return;
                }
                this.closeSocket();
                this.setConnected(false);
                this.scheduleReconnect();
            };
            ws.onclose = () => {
                if (this.socket !== ws) {
                    return;
                }
                this.closeSocket();
                this.setConnected(false);
                this.scheduleReconnect();
            };
        } catch (e) {
            this.closeSocket();
            this.setConnected(false);
            this.scheduleReconnect();
            // Retry quietly on the next reconnect interval.
        }
    }

    private scheduleReconnect(): void {
        const interval = this.reconnectIntervalSec > 0.25 ? this.reconnectIntervalSec : 2.0;
        this.nextReconnectAt = getTime() + interval;
    }

    private setConnected(state: boolean): void {
        if (!state) {
            SignalChainLabBridgeClient.latestAudio = null;
        }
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
            this.closeSocket();
            this.setConnected(false);
            this.scheduleReconnect();
        }
    }
}
