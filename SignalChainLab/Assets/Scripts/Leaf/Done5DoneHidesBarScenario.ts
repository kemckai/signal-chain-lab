import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {
  DEFAULT_CHAIN_TEXT,
  findTextValue,
  tapNamed,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class Done5DoneHidesBarScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()
    const interactor = new DefaultLeafInteractor()

    await tapNamed(interactor, "MomentaryDelayHit")
    await waitUntil(
      () => {
        const bar = findSceneObjectByName("pedalControlBar")
        return bar !== undefined && bar.isEnabledInHierarchy
      },
      8000,
      () => "Selecting Momentary Delay did not show the control bar",
    )

    await tapNamed(interactor, "Done")
    await waitUntil(
      () => {
        const bar = findSceneObjectByName("pedalControlBar")
        return bar !== undefined && !bar.isEnabledInHierarchy
      },
      8000,
      () => "Done did not hide the control bar",
    )

    const bar = findSceneObjectByName("pedalControlBar")
    expect(bar !== undefined && !bar.isEnabledInHierarchy, "Done hides the floating control bar").toBe(true)
    expect(findTextValue(DEFAULT_CHAIN_TEXT), "Pedalboard chain readout remains after Done").toBe(DEFAULT_CHAIN_TEXT)
    expect(findTextValue("Play"), "Play remains available after Done").toBe("Play")
  }
}
