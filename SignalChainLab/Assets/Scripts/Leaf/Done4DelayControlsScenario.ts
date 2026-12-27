import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {
  delayLayerVolume,
  findAnyText,
  findTextValue,
  riffAudioPlaying,
  requireInteractable,
  tapNamed,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class Done4DelayControlsScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()
    const interactor = new DefaultLeafInteractor()

    await tapNamed(interactor, "PlayPause")
    await waitUntil(() => riffAudioPlaying(), 8000, () => "Play did not start audio before Delay tweaks")

    await tapNamed(interactor, "MomentaryDelayHit")
    await waitUntil(
      () => {
        const bar = findSceneObjectByName("pedalControlBar")
        return bar !== undefined && bar.isEnabledInHierarchy && findTextValue("Momentary Delay") === "Momentary Delay"
      },
      8000,
      () => "Selecting Momentary Delay did not open its control bar",
    )

    const bar = findSceneObjectByName("pedalControlBar")
    expect(bar !== undefined && bar.isEnabledInHierarchy, "Delay control bar is visible").toBe(true)
    expect(findTextValue("Momentary Delay"), "Control bar labels the selected Delay pedal").toBe("Momentary Delay")
    expect(findAnyText(["Active", "Bypass"]), "Active/Bypass control is present").toBeTruthy()
    expect(findTextValue("Intensity"), "Intensity control is present").toBe("Intensity")

    const delayVolumeBefore = delayLayerVolume()
    expect(delayVolumeBefore, "Delay layers start with audible send").toBeGreaterThan(0)

    const slider = requireInteractable("IntensitySlider")
    await interactor.drag(slider, new vec3(-8, 0, 0), 600)
    await waitUntil(
      () => delayLayerVolume() < delayVolumeBefore - 0.01,
      8000,
      () => `Intensity drag did not lower delay send (before ${delayVolumeBefore}, after ${delayLayerVolume()})`,
    )
    const afterIntensity = delayLayerVolume()
    expect(afterIntensity, "Dragging Intensity down lowers Delay send").toBeLessThan(delayVolumeBefore)

    await tapNamed(interactor, "ActiveBypass")
    await waitUntil(
      () => findTextValue("Bypass") === "Bypass" && delayLayerVolume() < afterIntensity - 0.01,
      8000,
      () => "Bypass did not mute Delay echoes",
    )
    expect(findTextValue("Bypass"), "Bypass toggle updates the control label").toBe("Bypass")
    expect(delayLayerVolume(), "Bypass drops Delay echo volume").toBeLessThan(afterIntensity)
  }
}
