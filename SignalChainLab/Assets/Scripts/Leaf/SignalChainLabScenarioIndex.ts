import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {Done1IdleBoardScenario} from "./Done1IdleBoardScenario"
import {Done2PlayRiffScenario} from "./Done2PlayRiffScenario"
import {Done3ReorderFuzzScenario} from "./Done3ReorderFuzzScenario"
import {Done4DelayControlsScenario} from "./Done4DelayControlsScenario"
import {Done5DoneHidesBarScenario} from "./Done5DoneHidesBarScenario"
import {PlayReachIkScenario} from "./PlayReachIkScenario"

@component
export class SignalChainLabScenarioIndex extends BaseScriptComponent {
  @scenariosIndex
  static readonly scenarios: ScenarioMetadata[] = [
    {id: "done_1_idle_board", typename: Done1IdleBoardScenario.getTypeName()},
    {id: "done_2_play_riff", typename: Done2PlayRiffScenario.getTypeName()},
    {id: "done_3_reorder_fuzz", typename: Done3ReorderFuzzScenario.getTypeName()},
    {id: "done_4_delay_controls", typename: Done4DelayControlsScenario.getTypeName()},
    {id: "done_5_done_hides_bar", typename: Done5DoneHidesBarScenario.getTypeName()},
    {id: "play_reach_ik", typename: PlayReachIkScenario.getTypeName()},
  ]
}
