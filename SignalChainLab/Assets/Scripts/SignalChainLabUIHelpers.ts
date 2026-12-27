/**
 * SignalChainLabUIHelpers — Frame mount, icon load, scene lookup, and visible plates/strips.
 * Used only by SignalChainLabUI. Must not own chain data or public UI events.
 */
import {Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

export const CONTENT_LIFT_Z = 0.3
export const LABEL_LIFT_Z = 0.15
export const CHAIN_SIZE = new vec2(52, 5.2)
export const PLAY_SIZE = new vec2(26, 5.8)
export const DEFAULT_BAR_SIZE = new vec2(25, 16.5)
export const DEFAULT_CHAIN_TEXT = "Guitar → Wah → Fuzz War → Delay → Amp"
export const PLATE_COLOR = new vec4(0.08, 0.09, 0.12, 0.92)
export const FRAME_MARGIN = 0.4
export const COLLAPSED_COLLIDER = new vec3(1, 1, 1)

export function contentRootOf(frame: Frame): SceneObject {
  return frame.content.getChild(frame.content.getChildrenCount() - 1)
}

export function findInScene(name: string): SceneObject | null {
  const rootCount = global.scene.getRootObjectsCount()
  for (let i = 0; i < rootCount; i++) {
    const found = findByName(global.scene.getRootObject(i), name)
    if (found) {
      return found
    }
  }
  return null
}

function findByName(parent: SceneObject, name: string): SceneObject | null {
  if (parent.name === name) {
    return parent
  }
  const count = parent.getChildrenCount()
  for (let i = 0; i < count; i++) {
    const found = findByName(parent.getChild(i), name)
    if (found) {
      return found
    }
  }
  return null
}

function acceptIcon(texture: Texture | null, path: string): Texture | null {
  if (texture && !isNull(texture)) {
    return texture
  }
  return null
}

export function loadPlayArrowIcon(): Texture | null {
  try {
    return acceptIcon(requireAsset("../Icons/play_arrow.png") as Texture, "../Icons/play_arrow.png")
  } catch (e) {
    return null
  }
}

export function loadDoneIcon(): Texture | null {
  try {
    return acceptIcon(requireAsset("../Icons/done.png") as Texture, "../Icons/done.png")
  } catch (e) {
    return null
  }
}

export function loadPowerIcon(): Texture | null {
  try {
    return acceptIcon(requireAsset("../Icons/power_settings_new.png") as Texture, "../Icons/power_settings_new.png")
  } catch (e) {
    return null
  }
}

export function loadTuneIcon(): Texture | null {
  try {
    return acceptIcon(requireAsset("../Icons/tune.png") as Texture, "../Icons/tune.png")
  } catch (e) {
    return null
  }
}

export function addVisiblePlate(
  parent: SceneObject,
  size: vec2,
  name: string,
  color: vec4 = PLATE_COLOR,
  cornerRadius: number = 0.85
): RoundedRectangle {
  const plateObject = createChildSceneObjectWithParentLayer(name, parent)
  const plate = plateObject.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
  plate.size = size
  plate.cornerRadius = cornerRadius
  plate.backgroundColor = color
  plate.initialize()
  return plate
}

export function addAccentStrip(
  parent: SceneObject,
  size: vec2,
  localPos: vec3,
  color: vec4,
  name: string,
  cornerRadius: number = 0.18
): RoundedRectangle {
  const obj = createChildSceneObjectWithParentLayer(name, parent)
  obj.getTransform().setLocalPosition(localPos)
  const rect = obj.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
  rect.size = size
  rect.cornerRadius = cornerRadius
  rect.backgroundColor = color
  rect.initialize()
  return rect
}

export function liftLocalZ(object: SceneObject, z: number): void {
  object.getTransform().setLocalPosition(new vec3(0, 0, z))
}

function hideSubtree(root: SceneObject): void {
  if (!root || isNull(root)) {
    return
  }
  root.enabled = false
  const visual = root.getComponent("Component.RenderMeshVisual") as RenderMeshVisual | null
  if (visual && !isNull(visual)) {
    visual.enabled = false
  }
  const colliders = root.getComponents("Physics.ColliderComponent") as ColliderComponent[]
  for (let i = 0; i < colliders.length; i++) {
    shrinkBoxCollider(colliders[i], COLLAPSED_COLLIDER)
  }
  const count = root.getChildrenCount()
  for (let i = 0; i < count; i++) {
    hideSubtree(root.getChild(i))
  }
}

function hideNamedDescendants(root: SceneObject, name: string): void {
  if (!root || isNull(root)) {
    return
  }
  if (root.name === name) {
    hideSubtree(root)
    return
  }
  const count = root.getChildrenCount()
  for (let i = 0; i < count; i++) {
    hideNamedDescendants(root.getChild(i), name)
  }
}

function shrinkBoxCollider(collider: ColliderComponent | null, size: vec3): void {
  if (!collider || isNull(collider)) {
    return
  }
  collider.enabled = false
  collider.debugDrawEnabled = false
  const shape = collider.shape
  if (shape && !isNull(shape)) {
    const box = shape as BoxShape
    if (box.size) {
      box.size = size
    }
  }
}

export function compactFrameChrome(frame: Frame, innerSize: vec2): void {
  if (!frame.initialized) {
    return
  }
  frame.autoScaleContent = false
  frame.allowScaling = false
  frame.allowTranslation = false
  frame.setUseFollow(false)
  frame.margin = FRAME_MARGIN
  frame.innerSize = innerSize
  frame.hideBody = true
  frame.cutOutCenter = true
  frame.hasShadow = false
  frame.showCloseButton = false
  frame.setCloseButtonSuppressed(true)
  frame.showFollowButton = false
  frame.interactionPlaneEnabled = false
  frame.onlyInteractOnBorder = false
  frame.grabZoneOnly = false
  const visual = frame.frameVisual
  if (visual) {
    visual.setEnabled(false)
    visual.setBorderOnly(true)
    visual.setCutOutCenter(true)
    visual.setOpacity(0)
  }
  const billboard = frame.billboardComponent
  if (billboard && !isNull(billboard)) {
    billboard.enabled = false
  }
  const host = frame.sceneObject
  hideNamedDescendants(host, "FrameChrome")
  hideNamedDescendants(host, "FramePanelObject")
  hideNamedDescendants(host, "FrameShadow")
  hideNamedDescendants(host, "CloseButton")
  hideNamedDescendants(host, "FollowButton")
  const compactSize = new vec3(Math.max(innerSize.x, 1), Math.max(innerSize.y, 1), 1)
  const plane = frame.interactionPlane
  if (plane && !isNull(plane)) {
    plane.targetingVisual = 0
    plane.drawDebug = false
    plane.planeSize = new vec2(compactSize.x, compactSize.y)
    plane.nearFieldDepth = 1
    plane.behindZoneDepth = 1
    plane.physicalZoneDepth = 1
    shrinkBoxCollider(plane.collider, COLLAPSED_COLLIDER)
    plane.enabled = false
  }
  hideNamedDescendants(host, "InteractionPlaneColliderRoot")
  shrinkBoxCollider(frame.collider, COLLAPSED_COLLIDER)
  disableHostTargeting(host)
}

function disableHostTargeting(host: SceneObject): void {
  const colliders = host.getComponents("Physics.ColliderComponent") as ColliderComponent[]
  for (let i = 0; i < colliders.length; i++) {
    shrinkBoxCollider(colliders[i], COLLAPSED_COLLIDER)
  }
  const interactables = host.getComponents("ScriptComponent") as ScriptComponent[]
  for (let i = 0; i < interactables.length; i++) {
    const script = interactables[i]
    if (script && !isNull(script) && script.getTypeName() !== "Component.ScriptComponent") {
      const typeName = script.getTypeName()
      if (typeName.indexOf("Interactable") >= 0) {
        script.enabled = false
      }
    }
  }
}

export function mountFrame(
  host: SceneObject,
  innerSize: vec2,
  canvasSize: vec2,
  onReady: (frame: Frame) => void
): void {
  new CanvasController(host).ensure(canvasSize)
  const frame = host.createComponent(Frame.getTypeName()) as Frame
  frame.autoScaleContent = false
  frame.allowScaling = false
  frame.allowTranslation = false
  frame.setUseFollow(false)
  frame.onInitialized.add(() => {
    frame.showCloseButton = false
    frame.showFollowButton = false
    frame.hideBody = true
    frame.margin = FRAME_MARGIN
    frame.innerSize = innerSize
    compactFrameChrome(frame, innerSize)
    const contentRoot = createChildSceneObjectWithParentLayer("ContentRoot", frame.content)
    liftLocalZ(contentRoot, CONTENT_LIFT_Z)
    onReady(frame)
    compactFrameChrome(frame, innerSize)
  })
}
