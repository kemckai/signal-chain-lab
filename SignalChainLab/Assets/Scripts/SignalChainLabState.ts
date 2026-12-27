/**
 * SignalChainLabState — single owner of slot order, per-pedal active/bypass, intensity 0–100,
 * selected pedal id, playing flag, and Live/Demo mode flag. Pure logic; no scene access.
 */

import {
    DEFAULT_SLOT_ORDER,
    PedalId,
    chainReadoutText,
} from "./SignalChainLabAssetManifest";

export interface PedalRuntime {
    active: boolean;
    intensity: number;
}

export interface ChainSnapshot {
    order: PedalId[];
    selected: PedalId | null;
    playing: boolean;
    liveMode: boolean;
    pedals: { [id: string]: PedalRuntime };
    chainText: string;
}

export class SignalChainLabState {
    private visualView: number = 0;
    private visualColor: number = 0;

    setVisualization(view: number, color: number): void {
        this.visualView = view;
        this.visualColor = color;
    }

    getVisualView(): number { return this.visualView; }
    getVisualColor(): number { return this.visualColor; }

    private order: PedalId[] = DEFAULT_SLOT_ORDER.slice();
    private selected: PedalId | null = null;
    private playing: boolean = false;
    private liveMode: boolean = false;
    private pedals: { [id: string]: PedalRuntime } = {
        Wah: { active: true, intensity: 100 },
        FuzzWar: { active: true, intensity: 100 },
        MomentaryDelay: { active: true, intensity: 100 },
    };

    getSlotOrder(): PedalId[] {
        return this.order.slice();
    }

    getSelected(): PedalId | null {
        return this.selected;
    }

    isPlaying(): boolean {
        return this.playing;
    }

    isLiveMode(): boolean {
        return this.liveMode;
    }

    getPedal(id: PedalId): PedalRuntime {
        const p = this.pedals[id];
        return { active: p.active, intensity: p.intensity };
    }

    getSlotIndex(id: PedalId): number {
        return this.order.indexOf(id);
    }

    snapshot(): ChainSnapshot {
        return {
            order: this.getSlotOrder(),
            selected: this.selected,
            playing: this.playing,
            liveMode: this.liveMode,
            pedals: {
                Wah: this.getPedal("Wah"),
                FuzzWar: this.getPedal("FuzzWar"),
                MomentaryDelay: this.getPedal("MomentaryDelay"),
            },
            chainText: chainReadoutText(this.order),
        };
    }

    chainText(): string {
        return chainReadoutText(this.order);
    }

    setPlaying(playing: boolean): void {
        this.playing = playing;
    }

    setLiveMode(live: boolean): void {
        this.liveMode = live;
    }

    selectPedal(id: PedalId): void {
        this.selected = id;
    }

    clearSelection(): void {
        this.selected = null;
    }

    setActive(id: PedalId, active: boolean): void {
        this.pedals[id].active = active;
    }

    toggleActive(id: PedalId): boolean {
        this.pedals[id].active = !this.pedals[id].active;
        return this.pedals[id].active;
    }

    setIntensity(id: PedalId, percent: number): void {
        const clamped = Math.max(0, Math.min(100, percent));
        this.pedals[id].intensity = clamped;
    }

    canMoveLeft(): boolean {
        if (this.selected === null) {
            return false;
        }
        return this.getSlotIndex(this.selected) < this.order.length - 1;
    }

    canMoveRight(): boolean {
        if (this.selected === null) {
            return false;
        }
        return this.getSlotIndex(this.selected) > 0;
    }

    moveLeft(): boolean {
        if (!this.canMoveLeft() || this.selected === null) {
            return false;
        }
        const i = this.getSlotIndex(this.selected);
        return this.swapSlots(i, i + 1);
    }

    moveRight(): boolean {
        if (!this.canMoveRight() || this.selected === null) {
            return false;
        }
        const i = this.getSlotIndex(this.selected);
        return this.swapSlots(i, i - 1);
    }

    swapSlots(a: number, b: number): boolean {
        if (a < 0 || b < 0 || a >= this.order.length || b >= this.order.length || a === b) {
            return false;
        }
        const tmp = this.order[a];
        this.order[a] = this.order[b];
        this.order[b] = tmp;
        return true;
    }

    movePedalToSlot(id: PedalId, targetSlot: number): boolean {
        const current = this.getSlotIndex(id);
        if (current < 0 || targetSlot < 0 || targetSlot >= this.order.length || current === targetSlot) {
            return false;
        }
        return this.swapSlots(current, targetSlot);
    }
}
