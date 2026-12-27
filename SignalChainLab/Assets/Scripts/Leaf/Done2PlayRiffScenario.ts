import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {
  findTextValue,
  recordedLayerAudible,
  riffAudioPlaying,
  tapNamed,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class Done2PlayRiffScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()
    const interactor = new DefaultLeafInteractor()

    const playingBefore = riffAudioPlaying()
    expect(playingBefore, "Riff audio starts paused").toBe(false)
    expect(findTextValue("Play"), "Transport starts as Play").toBe("Play")

    await tapNamed(interactor, "PlayPause")
    await waitUntil(
      () => findTextValue("Pause") === "Pause" && riffAudioPlaying(),
      8000,
      () => "Play did not start the looping riff",
    )

    expect(findTextValue("Pause"), "Play switches the transport label to Pause").toBe("Pause")
    expect(riffAudioPlaying(), "Looping guitar riff AudioComponents must be playing").toBe(true)

    await waitUntil(() => recordedLayerAudible("RiffAll"), 8000,
      () => "Default chain must play only the synchronized 16-second all-pedals recording")

    const wave = findSceneObjectByName("WaveformRibbon")
    expect(wave !== undefined && wave.isEnabledInHierarchy, "Waveform pulses stay visible while playing").toBe(true)
    expect(findSceneObjectByName("CableRoot")?.isEnabledInHierarchy, "Signal cables stay enabled while playing").toBe(true)
  }
}
