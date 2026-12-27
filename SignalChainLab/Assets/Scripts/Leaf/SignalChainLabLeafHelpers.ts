/**
 * Shared LEAF lookups and taps for Signal Chain Lab done-criteria scenarios.
 */
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {
  findSceneObjectByName,
  findSceneObjectsByName,
  waitUntil,
} from "Leaf.lspkg/Utils/common/Utils"

export const DEFAULT_CHAIN_TEXT = "Guitar → Wah → Fuzz War → Delay → Amp"
export const REORDERED_CHAIN_TEXT = "Guitar → Fuzz War → Wah → Delay → Amp"

export function requireObject(name: string): SceneObject {
  const object = findSceneObjectByName(name)
  expect(object !== undefined && !isNull(object), `Missing scene object ${name}`).toBe(true)
  return object as SceneObject
}

export function requireInteractable(name: string): Interactable {
  const interactable = findInteractableByName(name, undefined, true)
  expect(interactable !== undefined && !isNull(interactable), `Missing enabled Interactable ${name}`).toBe(true)
  return interactable as Interactable
}

export function firstEnabledNamed(name: string): SceneObject | undefined {
  const matches = findSceneObjectsByName(name)
  for (let i = 0; i < matches.length; i++) {
    if (matches[i].isEnabledInHierarchy) {
      return matches[i]
    }
  }
  return undefined
}

export function findTextValue(expected: string): string | undefined {
  const texts = findSceneObjectsByName("Text")
  for (let i = 0; i < texts.length; i++) {
    if (!texts[i].isEnabledInHierarchy) {
      continue
    }
    const text = texts[i].getComponent("Component.Text") as Text | null
    if (text && !isNull(text) && text.text === expected) {
      return text.text
    }
  }
  return undefined
}

export function findAnyText(candidates: string[]): string | undefined {
  for (let i = 0; i < candidates.length; i++) {
    const found = findTextValue(candidates[i])
    if (found !== undefined) {
      return found
    }
  }
  return undefined
}

export function countEnabledBezierCables(): number {
  const cables = findSceneObjectsByName("BezierLine")
  let count = 0
  for (let i = 0; i < cables.length; i++) {
    if (!cables[i].isEnabledInHierarchy) {
      continue
    }
    const line = cables[i].getComponent("Component.ScriptComponent") as ScriptComponent | null
    if (line && !isNull(line)) {
      count++
    }
  }
  return count
}

const RIFF_LAYERS = ["RiffDry", "RiffWah", "RiffFuzz", "RiffDelay", "RiffWahFuzz", "RiffFuzzDelay", "RiffAll", "RiffFuzzFirstAll"]

export function riffAudioPlaying(): boolean {
  const host = findSceneObjectByName("SignalChainLabAudio")
  if (!host) {
    return false
  }
  // Riff layers live on separate child objects; exclude click and other SFX.
  for (let i = 0; i < host.getChildrenCount(); i++) { const child = host.getChild(i);
    if (!RIFF_LAYERS.includes(child.name)) {
      continue
    }
    const audio = child.getComponent("Component.AudioComponent") as AudioComponent | null
    if (audio && child.isEnabledInHierarchy && audio.isPlaying()) {
      return true
    }
  }
  return false
}

export function delayLayerVolume(): number {
  let volume = 0
  for (const name of ["RiffDelay", "RiffFuzzDelay", "RiffAll", "RiffFuzzFirstAll"]) {
    const layer = namedAudio(name)
    if (layer) {
      volume += layer.volume
    }
  }
  return volume
}

export function recordedLayerAudible(name: string): boolean {
  const selected = namedAudio(name)
  if (!selected || !selected.isPlaying() || selected.volume <= 0) {
    return false
  }
  for (const other of RIFF_LAYERS) {
    const layer = namedAudio(other)
    if (!layer || !layer.isPlaying() || Math.abs(layer.duration - 16) > 0.05) {
      return false
    }
    if (other !== name && layer.volume > 0.001) {
      return false
    }
    let difference = Math.abs(layer.position - selected.position) % 16
    difference = Math.min(difference, 16 - difference)
    if (difference > 0.15) {
      return false
    }
  }
  return true
}

function namedAudio(name: string): AudioComponent | null {
  const object = findSceneObjectByName(name)
  if (!object) {
    return null
  }
  return object.getComponent("Component.AudioComponent") as AudioComponent | null
}

export async function waitForLabReady(): Promise<void> {
  await waitUntil(
    () =>
      findInteractableByName("PlayPause", undefined, true) !== undefined &&
      findTextValue(DEFAULT_CHAIN_TEXT) !== undefined &&
      findSceneObjectByName("Wah") !== undefined,
    12000,
    () => "Signal Chain Lab UI or pedals did not become ready",
  )
}

export async function tapNamed(interactor: DefaultLeafInteractor, name: string): Promise<void> {
  const target = requireInteractable(name)
  await interactor.trigger(target)
}

export function pedalWorldX(name: string): number {
  return requireObject(name).getTransform().getWorldPosition().x
}
