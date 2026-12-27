import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName} from "Leaf.lspkg/Utils/common/Utils"
import {
  DEFAULT_CHAIN_TEXT,
  countEnabledBezierCables,
  findTextValue,
  pedalWorldX,
  requireObject,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class Done1IdleBoardScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()

    const wah = requireObject("Wah")
    const fuzz = requireObject("FuzzWar")
    const delay = requireObject("MomentaryDelay")
    expect(wah.isEnabledInHierarchy, "Wah must be visible").toBe(true)
    expect(fuzz.isEnabledInHierarchy, "Fuzz War must be visible").toBe(true)
    expect(delay.isEnabledInHierarchy, "Momentary Delay must be visible").toBe(true)

    const wahX = pedalWorldX("Wah")
    const fuzzX = pedalWorldX("FuzzWar")
    const delayX = pedalWorldX("MomentaryDelay")
    expect(wahX, "Wah sits on the right of Fuzz War").toBeGreaterThan(fuzzX)
    expect(fuzzX, "Fuzz War sits on the right of Momentary Delay").toBeGreaterThan(delayX)

    expect(countEnabledBezierCables(), "Four glowing signal cables must be enabled").toBe(4)
    const wave = findSceneObjectByName("WaveformRibbon")
    expect(wave !== undefined && wave.isEnabledInHierarchy, "Waveform ribbon must be present").toBe(true)

    expect(findTextValue(DEFAULT_CHAIN_TEXT), "Chain readout must show the default order").toBe(DEFAULT_CHAIN_TEXT)

    const bar = findSceneObjectByName("pedalControlBar")
    expect(bar !== undefined && !bar.isEnabledInHierarchy, "Control bar must stay hidden at rest").toBe(true)

    const play = findSceneObjectByName("playPauseButton")
    expect(play !== undefined && play.isEnabledInHierarchy, "Play button must be visible at rest").toBe(true)
    expect(findTextValue("Play"), "Play label must be readable").toBe("Play")
  }
}
