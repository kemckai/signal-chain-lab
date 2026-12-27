import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {IKBodyInteractor} from "Leaf.lspkg/Interactors/interactor/ik/IKBodyInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {
  findTextValue,
  requireInteractable,
  waitForLabReady,
} from "./SignalChainLabLeafHelpers"

@component
export class PlayReachIkScenario extends Scenario {
  async run(): Promise<void> {
    await waitForLabReady()
    const ik = new IKBodyInteractor()
    await ik.ready

    const play = requireInteractable("PlayPause")
    await ik.trigger(play, "right")
    await waitUntil(
      () => findTextValue("Pause") === "Pause",
      12000,
      () => "IK reach did not activate Play",
    )
    expect(findTextValue("Pause"), "A standing user can reach and pinch Play").toBe("Pause")
  }
}
