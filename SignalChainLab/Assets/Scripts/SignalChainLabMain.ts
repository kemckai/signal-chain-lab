/**
 * SignalChainLabMain — lifecycle, @input validation, wires State/Audio/Interactions/Cables/
 * PedalVisuals/BridgeClient, pushes UI setters, subscribes UI events, and positions pedalControlBar.
 */

import { SignalChainLabUI } from "./SignalChainLabUI";
import { SignalChainLabAudioController } from "./SignalChainLabAudioController";
import { SignalChainLabInteractions } from "./SignalChainLabInteractions";
import { SignalChainLabCableController } from "./SignalChainLabCableController";
import { SignalChainLabPedalVisuals } from "./SignalChainLabPedalVisuals";
import { SignalChainLabBridgeClient } from "./SignalChainLabBridgeClient";
import { SignalChainLabState } from "./SignalChainLabState";
import { SignalChainLabVisualization } from "./SignalChainLabVisualization";
import {
    PEDAL_CONTROL_LABEL,
    PedalId,
} from "./SignalChainLabAssetManifest";

@component
export class SignalChainLabMain extends BaseScriptComponent {
    @input
    debugColliders: boolean = false;

    @input
    labUi!: SignalChainLabUI;

    @input
    audioController!: SignalChainLabAudioController;

    @input
    interactions!: SignalChainLabInteractions;

    @input
    cableController!: SignalChainLabCableController;

    @input
    @allowUndefined
    pedalVisuals!: SignalChainLabPedalVisuals;

    @input
    @allowUndefined
    bridgeClient!: SignalChainLabBridgeClient;

    @input
    unitRoot!: SceneObject;

    @input
    pedalboard!: SceneObject;

    @input
    pedalControlBar!: SceneObject;

    @input
    wahPedal!: SceneObject;

    @input
    fuzzWarPedal!: SceneObject;

    @input
    momentaryDelayPedal!: SceneObject;

    @input
    camera!: Camera;

    @input
    boardDistanceCm: number = 75;

    @input
    boardHeightYCm: number = -22;

    @input
    boardTiltDeg: number = 15;

    @input
    controlBarLiftCm: number = 20.8;

    private state: SignalChainLabState = new SignalChainLabState();
    private started: boolean = false;
    private pairingMessage: string = "";
    private lastPedalSelectAt: number = -10;
    private playSelectGuardUntil: number = -10;

    onAwake(): void {
        if (
            !this.labUi ||
            !this.audioController ||
            !this.interactions ||
            !this.cableController ||
            !this.unitRoot ||
            !this.pedalboard ||
            !this.pedalControlBar ||
            !this.wahPedal ||
            !this.fuzzWarPedal ||
            !this.momentaryDelayPedal ||
            !this.camera
        ) {
            print("SignalChainLabMain: required @input not wired. Check bootstrap.");
            return;
        }
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        if (this.debugColliders) {
            this.setColliderDebugAll(this.unitRoot, true);
        }
    }

    private onStart(): void {
        SignalChainLabVisualization.onChange = (view: number, color: number) => {
            this.state.setVisualization(view, color);
        };
        this.resolveOptionalControllers();
        this.applyBoardPose();
        this.audioController.prepare();
        if (this.pedalVisuals) {
            this.pedalVisuals.initialize();
        }
        this.interactions.setIntentHandlers(
            (id: PedalId) => this.onPedalSelected(id),
            (id: PedalId, slotIndex: number) => this.onPedalDropped(id, slotIndex)
        );
        this.interactions.placePedals(this.state.getSlotOrder(), false);

        this.labUi.onPlayPause.add(() => this.onPlayPause());
        this.labUi.onToggleLiveMode.add(() => this.onToggleLiveMode());
        this.labUi.onToggleActive.add((payload: { isActive: boolean }) => this.onToggleActive(payload));
        this.labUi.onIntensityChanged.add((payload: { percent: number }) => this.onIntensityChanged(payload));
        this.labUi.onMoveLeft.add(() => this.onMoveLeft());
        this.labUi.onMoveRight.add(() => this.onMoveRight());
        this.labUi.onDone.add(() => this.onDone());

        if (this.bridgeClient) {
            this.bridgeClient.setStatusListener((connected: boolean) => {
                this.labUi.setBridgeConnected(connected);
            });
            this.bridgeClient.setPairingListener((message: string) => {
                this.pairingMessage = message;
                this.labUi.setChainText(message || this.state.snapshot().chainText);
            });
        }

        this.started = true;
        this.pedalControlBar.enabled = false;
        this.labUi.hideControlBar();
        this.labUi.setPlaying(false);
        this.labUi.setLiveMode(false);
        this.pushPresentation(false, true);
    }

    private resolveOptionalControllers(): void {
        if (!this.pedalVisuals || isNull(this.pedalVisuals)) {
            this.pedalVisuals = this.findComponentInSubtree(
                this.unitRoot,
                SignalChainLabPedalVisuals.getTypeName()
            ) as SignalChainLabPedalVisuals;
        }
        if (!this.bridgeClient || isNull(this.bridgeClient)) {
            this.bridgeClient = this.findComponentInSubtree(
                this.unitRoot,
                SignalChainLabBridgeClient.getTypeName()
            ) as SignalChainLabBridgeClient;
        }
    }

    private findComponentInSubtree(obj: SceneObject, typeName: string): Component | null {
        const comp = obj.getComponent(typeName as any);
        if (comp && !isNull(comp)) {
            return comp;
        }
        for (let i = 0; i < obj.getChildrenCount(); i++) {
            const found = this.findComponentInSubtree(obj.getChild(i), typeName);
            if (found) {
                return found;
            }
        }
        return null;
    }

    private applyBoardPose(): void {
        const t = this.pedalboard.getTransform();
        t.setWorldPosition(new vec3(0, this.boardHeightYCm, -this.boardDistanceCm));
        const tiltRad = (this.boardTiltDeg * Math.PI) / 180;
        t.setWorldRotation(quat.angleAxis(tiltRad, vec3.right()));
    }

    private onPlayPause(): void {
        if (!this.started) {
            return;
        }
        this.playSelectGuardUntil = getTime() + 0.4;
        const selectFromSamePinch = getTime() - this.lastPedalSelectAt < 0.35;
        this.audioController.playClick();
        const next = !this.state.isPlaying();
        this.state.setPlaying(next);
        if (next) {
            this.audioController.startRiff();
        } else {
            this.audioController.pauseRiff();
        }
        this.labUi.setPlaying(next);
        this.cableController.setPlaying(next);
        this.audioController.applyMix(this.state.snapshot());
        if (selectFromSamePinch || this.state.getSelected() === null) {
            this.clearPedalSelectionUi();
        }
    }

    private onToggleLiveMode(): void {
        if (!this.started) {
            return;
        }
        this.playSelectGuardUntil = getTime() + 0.35;
        this.audioController.playClick();
        const next = !this.state.isLiveMode();
        this.state.setLiveMode(next);
        this.audioController.setLiveMode(next);
        this.cableController.setLiveMode(next);
        this.labUi.setLiveMode(next);
        if (this.bridgeClient) {
            this.bridgeClient.setActive(next);
        }
        this.pushPresentation(false, true);
    }

    private onPedalSelected(id: PedalId): void {
        if (!this.started) {
            return;
        }
        if (getTime() < this.playSelectGuardUntil) {
            return;
        }
        this.lastPedalSelectAt = getTime();
        // Tapping the already-selected pedal toggles its control panel closed
        if (this.state.getSelected() === id && this.pedalControlBar.enabled) {
            this.audioController.playClick();
            this.clearPedalSelectionUi();
            return;
        }
        this.audioController.playStomp();
        if (this.pedalVisuals) {
            this.pedalVisuals.triggerStomp(id);
        }
        this.state.selectPedal(id);
        this.interactions.setSelected(id);
        this.labUi.showControlBar();
        this.syncControlBarUi();
        this.placeControlBar();
    }

    private onPedalDropped(id: PedalId, slotIndex: number): void {
        if (!this.started) {
            return;
        }
        const changed = this.state.movePedalToSlot(id, slotIndex);
        this.interactions.placePedals(this.state.getSlotOrder(), true);
        if (changed) {
            this.audioController.playReorder();
            this.pushPresentation(true, true);
        } else {
            this.pushPresentation(false, false);
        }
        if (this.state.getSelected() !== null) {
            this.placeControlBar();
        }
    }

    private onToggleActive(payload: { isActive: boolean }): void {
        if (!this.started) {
            return;
        }
        const selected = this.state.getSelected();
        if (selected === null) {
            return;
        }
        this.audioController.playStomp();
        if (this.pedalVisuals) {
            this.pedalVisuals.triggerStomp(selected);
        }
        this.state.setActive(selected, payload.isActive);
        this.syncControlBarUi();
        this.pushPresentation(false, true);
    }

    private onIntensityChanged(payload: { percent: number }): void {
        if (!this.started) {
            return;
        }
        const selected = this.state.getSelected();
        if (selected === null) {
            return;
        }
        this.state.setIntensity(selected, payload.percent);
        this.labUi.setIntensityPercent(this.state.getPedal(selected).intensity);
        // Continuous knob/slider updates are throttled to ~30 Hz inside bridgeClient
        this.pushPresentation(false, false);
    }

    private onMoveLeft(): void {
        this.nudgeSelected(true);
    }

    private onMoveRight(): void {
        this.nudgeSelected(false);
    }

    private nudgeSelected(left: boolean): void {
        if (!this.started) {
            return;
        }
        const changed = left ? this.state.moveLeft() : this.state.moveRight();
        if (!changed) {
            return;
        }
        this.audioController.playReorder();
        this.interactions.placePedals(this.state.getSlotOrder(), true);
        this.syncControlBarUi();
        this.placeControlBar();
        this.pushPresentation(true, true);
    }

    private onDone(): void {
        if (!this.started) {
            return;
        }
        this.audioController.playClick();
        this.clearPedalSelectionUi();
    }

    private clearPedalSelectionUi(): void {
        this.state.clearSelection();
        this.interactions.setSelected(null);
        this.labUi.hideControlBar();
        this.pedalControlBar.enabled = false;
    }

    private syncControlBarUi(): void {
        const selected = this.state.getSelected();
        if (selected === null) {
            return;
        }
        const pedal = this.state.getPedal(selected);
        this.labUi.setPedalTheme(selected);
        this.labUi.setSelectedPedalLabel(PEDAL_CONTROL_LABEL[selected]);
        this.labUi.setActiveState(pedal.active);
        this.labUi.setIntensityPercent(pedal.intensity);
        this.labUi.setReorderAvailability(this.state.canMoveLeft(), this.state.canMoveRight());
    }

    private placeControlBar(): void {
        const selected = this.state.getSelected();
        if (selected === null) {
            return;
        }
        const pedal = this.pedalObject(selected);
        const pedalPos = pedal.getTransform().getWorldPosition();
        // Use the tallest pedal as a common reference so the panel stays steady
        // when switching between pedals or reordering them.
        const barY = this.boardHeightYCm + this.controlBarLiftCm - 1.1;
        // Center and scale the wide panel so every pedal's controls stay inside the view.
        const barPos = new vec3(0, barY, pedalPos.z + 2);
        const barT = this.pedalControlBar.getTransform();
        barT.setWorldPosition(barPos);
        barT.setLocalScale(new vec3(0.8, 0.8, 0.8));
        const camPos = this.camera.getSceneObject().getTransform().getWorldPosition();
        const toCam = camPos.sub(barPos);
        if (toCam.length > 0.001) {
            barT.setWorldRotation(quat.lookAt(toCam.normalize(), vec3.up()));
        }
    }

    private pushPresentation(orderChanged: boolean, immediateBridge: boolean = false): void {
        const snap = this.state.snapshot();
        this.labUi.setChainText(this.pairingMessage || snap.chainText);
        if (orderChanged) {
            this.labUi.pulseChainReadout();
        }
        this.audioController.applyMix(snap);
        this.cableController.applyChain(snap);
        this.cableController.setPlaying(snap.playing);
        this.cableController.setLiveMode(snap.liveMode);
        if (this.pedalVisuals) {
            this.pedalVisuals.applyState(snap);
        }
        if (this.bridgeClient) {
            this.bridgeClient.sendState(snap, immediateBridge);
        }
    }

    private pedalObject(id: PedalId): SceneObject {
        if (id === "Wah") {
            return this.wahPedal;
        }
        if (id === "FuzzWar") {
            return this.fuzzWarPedal;
        }
        return this.momentaryDelayPedal;
    }

    private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
        const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null;
        if (c) {
            c.debugDrawEnabled = enable;
        }
        const b = obj.getComponent("Physics.BodyComponent") as ColliderComponent | null;
        if (b) {
            b.debugDrawEnabled = enable;
        }
        for (let i = 0; i < obj.getChildrenCount(); i++) {
            this.setColliderDebugAll(obj.getChild(i), enable);
        }
    }
}
