import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {
  DEFAULT_CHAIN_TEXT,
  REORDERED_CHAIN_TEXT,
  findTextValue,
  recordedLayerAudible,
  pedalWorldX,
  tapNamed,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class Done3ReorderFuzzScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()
    const interactor = new DefaultLeafInteractor()

    expect(findTextValue(DEFAULT_CHAIN_TEXT), "Starts from the default chain").toBe(DEFAULT_CHAIN_TEXT)
    const fuzzBefore = pedalWorldX("FuzzWar")
    const wahBefore = pedalWorldX("Wah")
    expect(fuzzBefore, "Fuzz War starts left of Wah").toBeLessThan(wahBefore)

    await tapNamed(interactor, "FuzzWarHit")
    await waitUntil(
      () => findTextValue("Move Right") === "Move Right",
      8000,
      () => "Selecting Fuzz War did not open the control bar",
    )

    await tapNamed(interactor, "MoveRight")
    await waitUntil(
      () => findTextValue(REORDERED_CHAIN_TEXT) === REORDERED_CHAIN_TEXT,
      8000,
      () => "Move Right did not rewrite the chain readout",
    )

    expect(findTextValue(REORDERED_CHAIN_TEXT), "Chain readout updates after reorder").toBe(REORDERED_CHAIN_TEXT)
    const fuzzAfter = pedalWorldX("FuzzWar")
    const wahAfter = pedalWorldX("Wah")
    expect(fuzzAfter, "Fuzz War moves into Wah's previous right slot").toBeGreaterThan(wahAfter)
    expect(fuzzAfter, "Fuzz War slot X changed").toBeGreaterThan(fuzzBefore)
    expect(wahAfter, "Wah slot X changed").toBeLessThan(wahBefore)
    await tapNamed(interactor, "PlayPause")
    await waitUntil(() => recordedLayerAudible("RiffFuzzFirstAll"), 8000,
      () => "Reordering did not crossfade to the fuzz-first recording")

    await tapNamed(interactor, "PlayPause")
  }
}
