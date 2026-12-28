/**
 * SignalChainLabUI — passive UIKit views with pedal-styled control panels, sleek dark studio
 * HUD, Live/Demo mode toggle, and Ableton bridge connection indicator.
 */
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexAlign, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {Slider} from "UIKit.lspkg/Scripts/Components/Slider/Slider"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {ContentWhite} from "UIKit.lspkg/Scripts/Themes/System-3.0/Colors"
import {System3} from "UIKit.lspkg/Scripts/Themes/System-3.0/System3"
import {ThemeService} from "UIKit.lspkg/Scripts/Themes/ThemeService"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {PEDAL_PANEL_THEME, PedalId} from "./SignalChainLabAssetManifest"
import {SignalChainLabVisualization as Vis, VISUAL_VIEWS, VISUAL_COLORS} from "./SignalChainLabVisualization"
import {
  CHAIN_SIZE,
  DEFAULT_BAR_SIZE,
  DEFAULT_CHAIN_TEXT,
  LABEL_LIFT_Z,
  PLATE_COLOR,
  PLAY_SIZE,
  addAccentStrip,
  addVisiblePlate,
  compactFrameChrome,
  contentRootOf,
  findInScene,
  liftLocalZ,
  mountFrame,
  loadDoneIcon,
  loadPlayArrowIcon,
  loadPowerIcon,
  loadTuneIcon
} from "./SignalChainLabUIHelpers"

@component
export class SignalChainLabUI extends BaseScriptComponent {
  @ui.label('<span style="color: #60A5FA;">SignalChainLabUI – Studio surfaces</span>')
  @ui.separator

  @ui.label('<span style="color: #60A5FA;">References</span>')
  @ui.group_start("References")
  @input
  @allowUndefined
  chainReadoutRoot!: SceneObject

  @input
  @allowUndefined
  playPauseRoot!: SceneObject

  @input
  @allowUndefined
  pedalControlBarRoot!: SceneObject

  @input
  @allowUndefined
  pauseIcon!: Texture

  @input
  @allowUndefined
  chevronLeftIcon!: Texture

  @input
  @allowUndefined
  chevronRightIcon!: Texture
  @ui.group_end

  @ui.separator
  @ui.label('<span style="color: #60A5FA;">Settings</span>')
  @ui.group_start("Settings")
  @input("vec4", "{1.0, 0.96, 0.88, 1.0}")
  @widget(new ColorWidget())
  chainTextColor!: vec4

  @input
  controlBarSizeCm!: vec2
  @ui.group_end

  private playPauseEvent: Event<void> = new Event<void>()
  private toggleLiveModeEvent: Event<void> = new Event<void>()
  private toggleActiveEvent: Event<{isActive: boolean}> = new Event<{isActive: boolean}>()
  private intensityChangedEvent: Event<{percent: number}> = new Event<{percent: number}>()
  private moveLeftEvent: Event<void> = new Event<void>()
  private moveRightEvent: Event<void> = new Event<void>()
  private doneEvent: Event<void> = new Event<void>()

  get onPlayPause(): PublicApi<void> { return this.playPauseEvent.publicApi() }
  get onToggleLiveMode(): PublicApi<void> { return this.toggleLiveModeEvent.publicApi() }
  get onToggleActive(): PublicApi<{isActive: boolean}> { return this.toggleActiveEvent.publicApi() }
  get onIntensityChanged(): PublicApi<{percent: number}> { return this.intensityChangedEvent.publicApi() }
  get onMoveLeft(): PublicApi<void> { return this.moveLeftEvent.publicApi() }
  get onMoveRight(): PublicApi<void> { return this.moveRightEvent.publicApi() }
  get onDone(): PublicApi<void> { return this.doneEvent.publicApi() }

  private playIcon: Texture | null = null
  private doneIcon: Texture | null = null
  private powerIcon: Texture | null = null
  private tuneIcon: Texture | null = null

  private chainFrame: Frame | null = null
  private playFrame: Frame | null = null
  private barFrame: Frame | null = null
  private chainContent: ElementContent | null = null
  private playContent: ElementContent | null = null
  private modeContent: ElementContent | null = null
  private bridgeDot: RoundedRectangle | null = null
  private bridgeLabel: ElementContent | null = null

  private barPlate: RoundedRectangle | null = null
  private barTopStrip: RoundedRectangle | null = null
  private barBottomStrip: RoundedRectangle | null = null
  private barAccentStripes: RoundedRectangle[] = []
  private pedalLabel: ElementContent | null = null
  private activeButton: Button | null = null
  private activeContent: ElementContent | null = null
  private intensityLabel: ElementContent | null = null
  private intensityValue: ElementContent | null = null
  private intensitySlider: Slider | null = null
  private moveLeftButton: Button | null = null
  private moveRightButton: Button | null = null
  private doneButton: Button | null = null

  private cachedChainText: string = DEFAULT_CHAIN_TEXT
  private cachedPlaying: boolean = false
  private cachedLiveMode: boolean = false
  private cachedBridgeConnected: boolean = false
  private cachedPedalId: PedalId = "MomentaryDelay"
  private cachedPedalName: string = "QUICKSTEP DELAY"
  private cachedActive: boolean = true
  private cachedIntensity: number = 100
  private cachedCanMoveLeft: boolean = true
  private cachedCanMoveRight: boolean = true
  private cachedBarVisible: boolean = false
  private built: boolean = false
  private syncing: boolean = false
  private pulseUntil: number = 0
  private pulseBaseScale: vec3 = new vec3(1, 1, 1)

  onAwake(): void {
    this.cachedBarVisible = false
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
    this.createEvent("LateUpdateEvent").bind(() => this.onLateUpdate())
  }

  setChainText(text: string): void {
    this.cachedChainText = text
    if (this.chainContent) {
      this.chainContent.text = text
    }
  }

  pulseChainReadout(): void {
    if (this.pulseUntil <= 0 && this.chainReadoutRoot && !isNull(this.chainReadoutRoot)) {
      this.pulseBaseScale = this.chainReadoutRoot.getTransform().getLocalScale()
    }
    this.pulseUntil = getTime() + 0.4
  }

  setPlaying(playing: boolean): void {
    this.cachedPlaying = playing
    this.applyPlaying()
  }

  setLiveMode(live: boolean): void {
    this.cachedLiveMode = live
    this.applyLiveMode()
  }

  setBridgeConnected(connected: boolean): void {
    this.cachedBridgeConnected = connected
    this.applyBridgeStatus()
  }

  setPedalTheme(id: PedalId): void {
    this.cachedPedalId = id
    this.applyPedalTheme()
  }

  showControlBar(): void {
    this.cachedBarVisible = true
    this.applyBarVisibility()
  }

  hideControlBar(): void {
    this.cachedBarVisible = false
    this.applyBarVisibility()
  }

  setSelectedPedalLabel(name: string): void {
    this.cachedPedalName = name
    if (this.pedalLabel) {
      this.pedalLabel.text = name
    }
  }

  setActiveState(isActive: boolean): void {
    this.cachedActive = isActive
    this.applyActiveState()
  }

  setIntensityPercent(percent: number): void {
    this.cachedIntensity = this.clampPercent(percent)
    this.applyIntensity(true)
  }

  setReorderAvailability(canMoveLeft: boolean, canMoveRight: boolean): void {
    this.cachedCanMoveLeft = canMoveLeft
    this.cachedCanMoveRight = canMoveRight
    this.applyReorderAvailability()
  }

  private onStart(): void {
    this.loadIcons()
    this.resolveHosts()
    if (!this.chainReadoutRoot || !this.playPauseRoot || !this.pedalControlBarRoot) {
      print("[SignalChainLabUI] Missing authored roots chainReadout / playPauseButton / pedalControlBar")
      return
    }

    this.cachedBarVisible = false
    ThemeService.getInstance().setTheme(System3)
    const barSize = this.resolvedBarSize()
    mountFrame(this.chainReadoutRoot, CHAIN_SIZE, new vec2(CHAIN_SIZE.x + 1, CHAIN_SIZE.y + 1), (frame) => {
      this.chainFrame = frame
      this.buildChainReadout(frame)
      this.applyCached()
    })
    mountFrame(this.playPauseRoot, PLAY_SIZE, new vec2(PLAY_SIZE.x + 1, PLAY_SIZE.y + 1), (frame) => {
      this.playFrame = frame
      this.buildTransportBar(frame)
      this.applyCached()
    })
    this.pedalControlBarRoot.enabled = true
    mountFrame(this.pedalControlBarRoot, barSize, new vec2(barSize.x + 1, barSize.y + 1), (frame) => {
      this.barFrame = frame
      this.buildControlBar(frame, barSize)
      this.built = true
      this.applyCached()
    })
  }

  private onUpdate(): void {
    this.compactLiveFrames()
    if (this.built && !this.cachedBarVisible && this.pedalControlBarRoot && !isNull(this.pedalControlBarRoot) && this.pedalControlBarRoot.enabled) {
      this.applyBarVisibility()
    }
    if (this.pulseUntil <= 0 || !this.chainReadoutRoot || isNull(this.chainReadoutRoot)) {
      return
    }
    const now = getTime()
    const remaining = this.pulseUntil - now
    const transform = this.chainReadoutRoot.getTransform()
    if (remaining <= 0) {
      this.pulseUntil = 0
      transform.setLocalScale(this.pulseBaseScale)
      if (this.chainContent) {
        this.chainContent.textColorOverride = this.resolvedChainColor()
      }
      return
    }
    const t = remaining / 0.4
    const boost = 1 + 0.08 * t
    transform.setLocalScale(new vec3(this.pulseBaseScale.x * boost, this.pulseBaseScale.y * boost, this.pulseBaseScale.z))
    if (this.chainContent) {
      this.chainContent.textColorOverride = new vec4(1, 1, 1, 1)
    }
  }

  private onLateUpdate(): void {
    if (this.visualizationRevision !== Vis.revision) {
      this.refreshVisualizationLabels()
    }
    this.compactLiveFrames()
    if (this.built && !this.cachedBarVisible && this.pedalControlBarRoot && !isNull(this.pedalControlBarRoot) && this.pedalControlBarRoot.enabled) {
      this.applyBarVisibility()
    }
  }

  private lastCompactTime: number = -1

  private compactLiveFrames(): void {
    // Frame chrome rarely changes; avoid traversing every UI subtree twice per frame.
    const now = getTime()
    if (this.lastCompactTime >= 0 && now >= this.lastCompactTime && now - this.lastCompactTime < 0.25) {
      return
    }
    this.lastCompactTime = now
    if (this.chainFrame) {
      compactFrameChrome(this.chainFrame, CHAIN_SIZE)
    }
    if (this.playFrame) {
      compactFrameChrome(this.playFrame, PLAY_SIZE)
    }
    if (this.barFrame) {
      compactFrameChrome(this.barFrame, this.resolvedBarSize())
    }
  }

  private loadIcons(): void {
    this.playIcon = loadPlayArrowIcon()
    this.doneIcon = loadDoneIcon()
    this.powerIcon = loadPowerIcon()
    this.tuneIcon = loadTuneIcon()
  }

  private resolveHosts(): void {
    if (!this.chainReadoutRoot || isNull(this.chainReadoutRoot)) {
      this.chainReadoutRoot = findInScene("chainReadout") as SceneObject
    }
    if (!this.playPauseRoot || isNull(this.playPauseRoot)) {
      this.playPauseRoot = findInScene("playPauseButton") as SceneObject
    }
    if (!this.pedalControlBarRoot || isNull(this.pedalControlBarRoot)) {
      this.pedalControlBarRoot = findInScene("pedalControlBar") as SceneObject
    }
  }

  private resolvedBarSize(): vec2 {
    // Wide, compact layout keeps every control above the pedals and within view.
    return DEFAULT_BAR_SIZE
  }

  private resolvedChainColor(): vec4 {
    if (this.chainTextColor) {
      return this.chainTextColor
    }
    return ContentWhite
  }

  private buildChainReadout(frame: Frame): void {
    const contentRoot = contentRootOf(frame)
    addVisiblePlate(contentRoot, new vec2(CHAIN_SIZE.x + 0.8, CHAIN_SIZE.y + 0.4), "ChainPlate", PLATE_COLOR, 1.1)
    addAccentStrip(
      contentRoot,
      new vec2(CHAIN_SIZE.x - 3.0, 0.10),
      new vec3(0, -CHAIN_SIZE.y * 0.5 + 0.45, 0.12),
      new vec4(0.48, 0.31, 0.18, 0.85),
      "ChainAccentLine",
      0.1
    )
    const labelObject = createChildSceneObjectWithParentLayer("ChainLabel", contentRoot)
    liftLocalZ(labelObject, LABEL_LIFT_Z)
    const content = labelObject.createComponent(ElementContent.getTypeName()) as ElementContent
    content.text = this.cachedChainText
    content.textSize = 32
    content.sizeOverride = new vec2(CHAIN_SIZE.x - 1, CHAIN_SIZE.y)
    content.wrapText = true
    content.useTextColorOverride = true
    content.textColorOverride = this.resolvedChainColor()
    this.chainContent = content
  }

  /** Transport bar near playPauseButton: Play/Pause + Demo/Live mode toggle + Bridge status badge. */
  private buildTransportBar(frame: Frame): void {
    const contentRoot = contentRootOf(frame)
    addVisiblePlate(contentRoot, new vec2(PLAY_SIZE.x + 0.6, PLAY_SIZE.y + 0.4), "TransportPlate", PLATE_COLOR, 1.0)

    const stack = createChildSceneObjectWithParentLayer("TransportStack", contentRoot)
    liftLocalZ(stack, LABEL_LIFT_Z)
    const stackFlex = stack.createComponent(FlexLayout.getTypeName()) as FlexLayout
    stackFlex.direction = FlexDirection.Column
    stackFlex.width = PLAY_SIZE.x
    stackFlex.height = PLAY_SIZE.y
    stackFlex.justifyContent = FlexJustify.Center
    stackFlex.alignItems = FlexAlign.Center
    stackFlex.rowGap = 0.45

    const row = createChildSceneObjectWithParentLayer("TransportRow", stack)
    const rowItem = row.createComponent(FlexItem.getTypeName()) as FlexItem
    rowItem.overrideWidth = PLAY_SIZE.x
    rowItem.overrideHeight = 4.4
    rowItem.flexShrink = 0
    const flex = row.createComponent(FlexLayout.getTypeName()) as FlexLayout
    flex.direction = FlexDirection.Row
    flex.width = PLAY_SIZE.x
    flex.height = 4.4
    flex.justifyContent = FlexJustify.SpaceBetween
    flex.alignItems = FlexAlign.Center
    flex.columnGap = 0.6
    flex.paddingLeft = 0.5
    flex.paddingRight = 0.5

    // 1. Play / Pause button (name "PlayPause" preserved for LEAF tests)
    const playObj = createChildSceneObjectWithParentLayer("PlayPause", row)
    const playItem = playObj.createComponent(FlexItem.getTypeName()) as FlexItem
    playItem.overrideWidth = 8.4
    playItem.overrideHeight = 4.2
    playItem.flexShrink = 0
    const playBtn = playObj.createComponent(Button.getTypeName()) as Button
    playBtn.setVariant({theme: "System3", shape: "Rectangle", style: "Primary"})
    playBtn.size = new vec3(8.4, 4.2, 1)
    playBtn.initialize()
    const playContent = addContentToElement(playObj, {
      text: "Play",
      leadingIcon: this.playIcon !== null ? this.playIcon : undefined,
      textSize: 36
    })
    playContent.useTextColorOverride = true
    playContent.textColorOverride = ContentWhite
    if (this.playIcon) {
      playContent.leadingIconSize = 1.6
    }
    playBtn.onTriggerUp.add(() => { this.playPauseEvent.invoke() })
    this.playContent = playContent

    // 2. Demo / Live Mode Toggle
    const modeObj = createChildSceneObjectWithParentLayer("ModeToggle", row)
    const modeItem = modeObj.createComponent(FlexItem.getTypeName()) as FlexItem
    modeItem.overrideWidth = 8.6
    modeItem.overrideHeight = 4.2
    modeItem.flexShrink = 0
    const modeBtn = modeObj.createComponent(Button.getTypeName()) as Button
    modeBtn.setVariant({theme: "System3", shape: "Rectangle", style: "Secondary"})
    modeBtn.size = new vec3(8.6, 4.2, 1)
    modeBtn.initialize()
    const modeContent = addContentToElement(modeObj, {
      text: "Demo",
      textSize: 32
    })
    modeContent.useTextColorOverride = true
    modeContent.textColorOverride = ContentWhite
    modeBtn.onTriggerUp.add(() => { this.toggleLiveModeEvent.invoke() })
    this.modeContent = modeContent

    // 3. Compact Bridge Connection Indicator
    const statusObj = createChildSceneObjectWithParentLayer("BridgeStatus", row)
    const statusItem = statusObj.createComponent(FlexItem.getTypeName()) as FlexItem
    statusItem.overrideWidth = 6.6
    statusItem.overrideHeight = 4.2
    statusItem.flexShrink = 0
    this.bridgeDot = addAccentStrip(
      statusObj,
      new vec2(0.95, 0.95),
      new vec3(-2.35, 0, 0.08),
      new vec4(0.45, 0.48, 0.54, 1.0),
      "BridgeDot",
      0.47
    )
    const labelObj = createChildSceneObjectWithParentLayer("BridgeText", statusObj)
    labelObj.getTransform().setLocalPosition(new vec3(0.55, 0, 0.12))
    const label = labelObj.createComponent(ElementContent.getTypeName()) as ElementContent
    label.text = "Bridge"
    label.textSize = 28
    label.sizeOverride = new vec2(4.8, 3.2)
    label.useTextColorOverride = true
    label.textColorOverride = new vec4(0.7, 0.74, 0.8, 1.0)
    this.bridgeLabel = label

    const views = createChildSceneObjectWithParentLayer("VisualizationRow", stack)
    const viewsItem = views.createComponent(FlexItem.getTypeName()) as FlexItem
    viewsItem.overrideWidth = PLAY_SIZE.x
    viewsItem.overrideHeight = 3.2
    viewsItem.flexShrink = 0
    const viewsFlex = views.createComponent(FlexLayout.getTypeName()) as FlexLayout
    viewsFlex.direction = FlexDirection.Row
    viewsFlex.width = PLAY_SIZE.x
    viewsFlex.height = 3.2
    viewsFlex.justifyContent = FlexJustify.Center
    viewsFlex.alignItems = FlexAlign.Center
    viewsFlex.columnGap = 0.6

    const buttonWidth = (PLAY_SIZE.x - 1.6) / 2
    const viewButton = this.makeBarButton(views, "VisualizationView", "View: " + VISUAL_VIEWS[Vis.view],
      buttonWidth, 3.2, "Secondary", null, () => {
        Vis.cycleView()
        this.refreshVisualizationLabels()
      })
    const colorButton = this.makeBarButton(views, "VisualizationColor", "Rings: " + VISUAL_COLORS[Vis.color],
      buttonWidth, 3.2, "Secondary", null, () => {
        Vis.cycleColor()
        this.refreshVisualizationLabels()
      })
    this.viewContent = viewButton.getSceneObject().getComponent(ElementContent.getTypeName()) as ElementContent
    this.colorContent = colorButton.getSceneObject().getComponent(ElementContent.getTypeName()) as ElementContent
    if (!this.viewContent) {
      this.viewContent = this.findElementContent(viewButton.getSceneObject())
    }
    if (!this.colorContent) {
      this.colorContent = this.findElementContent(colorButton.getSceneObject())
    }

    flex.refreshChildren()
    viewsFlex.refreshChildren()
    stackFlex.refreshChildren()
    this.refreshVisualizationLabels()
    this.applyPlaying()
    this.applyLiveMode()
    this.applyBridgeStatus()
  }

  private viewContent: ElementContent | null = null
  private colorContent: ElementContent | null = null
  private visualizationRevision: number = -1

  private findElementContent(obj: SceneObject): ElementContent | null {
    const found = obj.getComponentsInDescendants(ElementContent.getTypeName()) as ElementContent[]
    return found && found.length > 0 ? found[0] : null
  }

  private refreshVisualizationLabels(): void {
    if (this.viewContent) {
      this.viewContent.text = "View: " + VISUAL_VIEWS[Vis.view]
    }
    if (this.colorContent) {
      this.colorContent.text = "Rings: " + VISUAL_COLORS[Vis.color]
    }
    this.visualizationRevision = Vis.revision
  }

  private buildControlBar(frame: Frame, barSize: vec2): void {
    const contentRoot = contentRootOf(frame)
    this.barPlate = addVisiblePlate(contentRoot, new vec2(barSize.x + 0.8, barSize.y + 0.8), "BarPlate", PLATE_COLOR, 1.0)

    // Pedal-themed top & bottom trim bars + retro accent stripes (re-colored per pedal!)
    this.barTopStrip = addAccentStrip(
      contentRoot,
      new vec2(barSize.x - 0.6, 0.55),
      new vec3(0, barSize.y * 0.5 + 0.05, 0.08),
      new vec4(0.82, 0.85, 0.90, 1.0),
      "BarTopTrim",
      0.22
    )
    this.barBottomStrip = addAccentStrip(
      contentRoot,
      new vec2(barSize.x - 0.6, 0.45),
      new vec3(0, -barSize.y * 0.5 - 0.05, 0.08),
      new vec4(0.85, 0.14, 0.18, 1.0),
      "BarBottomTrim",
      0.2
    )
    this.barAccentStripes = []
    for (let i = 0; i < 4; i++) {
      const strip = addAccentStrip(
        contentRoot,
        new vec2(barSize.x - 1.2, 0.18),
        new vec3(0, barSize.y * 0.5 - 0.42 - i * 0.22, 0.08),
        new vec4(0.8, 0.8, 0.8, 1.0),
        "PedalStripe_" + i,
        0.08
      )
      this.barAccentStripes.push(strip)
    }

    const column = createChildSceneObjectWithParentLayer("BarColumn", contentRoot)
    liftLocalZ(column, LABEL_LIFT_Z)
    const col = column.createComponent(FlexLayout.getTypeName()) as FlexLayout
    col.direction = FlexDirection.Column
    col.width = barSize.x
    col.height = barSize.y
    col.justifyContent = FlexJustify.SpaceBetween
    col.alignItems = FlexAlign.Stretch
    col.rowGap = 0.35
    col.paddingTop = 1.0
    col.paddingBottom = 0.55
    col.paddingLeft = 0.6
    col.paddingRight = 0.6

    const inner = barSize.x - 1.2
    const header = createChildSceneObjectWithParentLayer("BarHeader", column)
    const headerItem = header.createComponent(FlexItem.getTypeName()) as FlexItem
    headerItem.overrideWidth = inner
    headerItem.overrideHeight = 3.0
    headerItem.flexShrink = 0
    const headerFlex = header.createComponent(FlexLayout.getTypeName()) as FlexLayout
    headerFlex.direction = FlexDirection.Row
    headerFlex.width = inner
    headerFlex.height = 3.0
    headerFlex.justifyContent = FlexJustify.SpaceBetween
    headerFlex.alignItems = FlexAlign.Center
    headerFlex.columnGap = 0.6

    const titleWidth = inner * 0.34
    const activeWidth = inner * 0.36
    const doneWidth = inner - titleWidth - activeWidth - 1.2
    this.pedalLabel = this.addStandaloneLabel(header, this.cachedPedalName, 34, new vec2(titleWidth, 2.6), 2.6)
    const titleItem = this.pedalLabel.getSceneObject().getComponent(FlexItem.getTypeName()) as FlexItem
    if (titleItem) {
      titleItem.overrideWidth = titleWidth
    }
    this.buildActiveToggle(header, activeWidth)
    this.buildDoneButton(header, doneWidth)
    this.buildIntensityBlock(column, inner)
    this.buildMoveRow(column, inner)
    headerFlex.refreshChildren()
    col.refreshChildren()
    this.applyPedalTheme()
  }

  private addStandaloneLabel(
    parent: SceneObject,
    text: string,
    textSize: number,
    box: vec2,
    height: number
  ): ElementContent {
    const object = createChildSceneObjectWithParentLayer(text, parent)
    const item = object.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideHeight = height
    item.flexShrink = 0
    const content = object.createComponent(ElementContent.getTypeName()) as ElementContent
    content.text = text
    content.textSize = textSize
    content.sizeOverride = box
    content.useTextColorOverride = true
    content.textColorOverride = ContentWhite
    return content
  }

  private buildActiveToggle(parent: SceneObject, width: number): void {
    const object = createChildSceneObjectWithParentLayer("ActiveBypass", parent)
    const item = object.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideHeight = 2.8
    item.overrideWidth = width
    item.flexShrink = 0
    const button = object.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Rectangle", style: "Primary"})
    button.size = new vec3(width, 2.8, 1)
    button.setIsToggleable(true)
    button.initialize()
    button.isOn = this.cachedActive
    const content = addContentToElement(object, {
      text: this.cachedActive ? "Active" : "Bypass",
      leadingIcon: this.powerIcon !== null ? this.powerIcon : undefined,
      textSize: 36
    })
    content.useTextColorOverride = true
    content.textColorOverride = ContentWhite
    if (this.powerIcon) {
      content.leadingIconSize = 1.6
    }
    button.onValueChange.add((value) => {
      if (this.syncing) {
        return
      }
      const isActive = value === 1
      this.cachedActive = isActive
      this.applyActiveLabels()
      this.toggleActiveEvent.invoke({isActive: isActive})
    })
    this.activeButton = button
    this.activeContent = content
  }

  private buildIntensityBlock(parent: SceneObject, width: number): void {
    const block = createChildSceneObjectWithParentLayer("IntensityBlock", parent)
    const blockItem = block.createComponent(FlexItem.getTypeName()) as FlexItem
    blockItem.overrideHeight = 3.6
    blockItem.flexShrink = 0
    const blockCol = block.createComponent(FlexLayout.getTypeName()) as FlexLayout
    blockCol.direction = FlexDirection.Column
    blockCol.width = width
    blockCol.height = 3.6
    blockCol.justifyContent = FlexJustify.Start
    blockCol.alignItems = FlexAlign.Stretch
    blockCol.rowGap = 0.25

    const labelRow = createChildSceneObjectWithParentLayer("IntensityLabels", block)
    const labelItem = labelRow.createComponent(FlexItem.getTypeName()) as FlexItem
    labelItem.overrideHeight = 1.4
    labelItem.flexShrink = 0
    const labelFlex = labelRow.createComponent(FlexLayout.getTypeName()) as FlexLayout
    labelFlex.direction = FlexDirection.Row
    labelFlex.width = width
    labelFlex.height = 1.4
    labelFlex.justifyContent = FlexJustify.SpaceBetween
    labelFlex.alignItems = FlexAlign.Center

    this.intensityLabel = this.addRowLabel(labelRow, "Intensity", 28, new vec2(width * 0.65, 1.4), this.tuneIcon)
    this.intensityValue = this.addRowLabel(labelRow, this.formatPercent(this.cachedIntensity), 30, new vec2(width * 0.30, 1.4), null)

    const sliderObject = createChildSceneObjectWithParentLayer("IntensitySlider", block)
    const sliderItem = sliderObject.createComponent(FlexItem.getTypeName()) as FlexItem
    sliderItem.overrideHeight = 1.9
    sliderItem.flexShrink = 0
    const slider = sliderObject.createComponent(Slider.getTypeName()) as Slider
    slider.setThemeOverride("System3")
    slider.size = new vec3(width, 1.4, 1)
    slider.colliderFitElement = false
    slider.colliderSize = new vec3(width, 3.0, 1)
    slider.initialize()
    slider.resetToValue(this.cachedIntensity / 100)
    slider.onKnobMoved.add((value) => {
      if (!slider.isDragging || this.syncing) {
        return
      }
      this.emitIntensity(value)
    })
    slider.onValueChange.add((value) => {
      if (this.syncing) {
        return
      }
      this.emitIntensity(value)
    })
    this.intensitySlider = slider
    blockCol.refreshChildren()
    labelFlex.refreshChildren()
  }

  private addRowLabel(parent: SceneObject, text: string, textSize: number, box: vec2, icon: Texture | null): ElementContent {
    const object = createChildSceneObjectWithParentLayer(text, parent)
    const item = object.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideWidth = box.x
    item.overrideHeight = box.y
    item.flexShrink = 0
    const content = object.createComponent(ElementContent.getTypeName()) as ElementContent
    content.text = text
    content.textSize = textSize
    content.sizeOverride = box
    content.useTextColorOverride = true
    content.textColorOverride = ContentWhite
    if (icon) {
      content.leadingIcon = icon
      content.leadingIconSize = 1.4
    }
    return content
  }

  private buildMoveRow(parent: SceneObject, width: number): void {
    const row = createChildSceneObjectWithParentLayer("MoveRow", parent)
    const item = row.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideHeight = 2.8
    item.flexShrink = 0
    const flex = row.createComponent(FlexLayout.getTypeName()) as FlexLayout
    flex.direction = FlexDirection.Row
    flex.width = width
    flex.height = 2.8
    flex.justifyContent = FlexJustify.SpaceBetween
    flex.alignItems = FlexAlign.Stretch
    flex.columnGap = 0.6

    const half = (width - 0.6) / 2
    this.moveLeftButton = this.makeBarButton(
      row,
      "MoveLeft",
      "Move Left",
      half,
      2.8,
      "Secondary",
      this.chevronLeftIcon,
      () => this.moveLeftEvent.invoke()
    )
    this.moveRightButton = this.makeBarButton(
      row,
      "MoveRight",
      "Move Right",
      half,
      2.8,
      "Secondary",
      this.chevronRightIcon,
      () => this.moveRightEvent.invoke()
    )
    flex.refreshChildren()
  }

  /** Clear, high-contrast Done button (Secondary style instead of Ghost so dismissal is obvious). */
  private buildDoneButton(parent: SceneObject, width: number): void {
    this.doneButton = this.makeBarButton(parent, "Done", "Done", width, 2.8, "Secondary", this.doneIcon, () => this.doneEvent.invoke())
  }

  private makeBarButton(
    parent: SceneObject,
    name: string,
    label: string,
    width: number,
    height: number,
    style: string,
    icon: Texture | null,
    onTrigger: () => void
  ): Button {
    const object = createChildSceneObjectWithParentLayer(name, parent)
    const item = object.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideWidth = width
    item.overrideHeight = height
    item.flexGrow = 1
    item.flexShrink = 0
    const button = object.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Rectangle", style: style})
    button.size = new vec3(width, height, 1)
    button.initialize()
    const content = addContentToElement(object, {
      text: label,
      leadingIcon: icon !== null ? icon : undefined,
      textSize: 30
    })
    content.useTextColorOverride = true
    content.textColorOverride = ContentWhite
    if (icon) {
      content.leadingIconSize = 1.5
    }
    button.onTriggerUp.add(onTrigger)
    return button
  }

  private applyCached(): void {
    this.setChainText(this.cachedChainText)
    this.applyPlaying()
    this.applyLiveMode()
    this.applyBridgeStatus()
    this.applyPedalTheme()
    this.setSelectedPedalLabel(this.cachedPedalName)
    this.applyActiveState()
    this.applyIntensity(true)
    this.applyReorderAvailability()
    this.applyBarVisibility()
  }

  private applyPedalTheme(): void {
    const theme = PEDAL_PANEL_THEME[this.cachedPedalId]
    if (!theme) {
      return
    }
    if (this.barPlate) {
      this.barPlate.backgroundColor = theme.plateColor
    }
    if (this.barTopStrip) {
      this.barTopStrip.backgroundColor = theme.topBarColor
    }
    if (this.barBottomStrip) {
      this.barBottomStrip.backgroundColor = theme.bottomBarColor
    }
    for (let i = 0; i < this.barAccentStripes.length; i++) {
      const strip = this.barAccentStripes[i]
      if (i < theme.accentStripeColors.length) {
        strip.sceneObject.enabled = true
        strip.backgroundColor = theme.accentStripeColors[i]
      } else {
        strip.sceneObject.enabled = false
      }
    }
    if (this.pedalLabel) {
      this.pedalLabel.textColorOverride = theme.headerColor
    }
    if (this.intensityLabel) {
      this.intensityLabel.text = theme.sliderLabel
      this.intensityLabel.textColorOverride = theme.textColor
    }
    if (this.intensityValue) {
      this.intensityValue.textColorOverride = theme.textColor
    }
  }

  private applyPlaying(): void {
    if (!this.playContent) {
      return
    }
    const playing = this.cachedPlaying
    this.playContent.text = playing ? "Pause" : "Play"
    const icon = playing ? this.pauseIcon : this.playIcon
    if (icon && !isNull(icon)) {
      this.playContent.leadingIcon = icon
      this.playContent.leadingIconSize = 1.6
    }
  }

  private applyLiveMode(): void {
    if (!this.modeContent) {
      return
    }
    this.modeContent.text = this.cachedLiveMode ? "Live" : "Demo"
    this.modeContent.textColorOverride = this.cachedLiveMode
      ? new vec4(0.32, 1.0, 0.56, 1.0)
      : ContentWhite
  }

  private applyBridgeStatus(): void {
    if (this.bridgeDot) {
      this.bridgeDot.backgroundColor = this.cachedBridgeConnected
        ? new vec4(0.20, 0.95, 0.45, 1.0)
        : new vec4(0.45, 0.48, 0.54, 1.0)
    }
    if (this.bridgeLabel) {
      this.bridgeLabel.text = this.cachedBridgeConnected ? "Live" : "Bridge"
      this.bridgeLabel.textColorOverride = this.cachedBridgeConnected
        ? new vec4(0.35, 1.0, 0.58, 1.0)
        : new vec4(0.68, 0.72, 0.78, 1.0)
    }
  }

  private applyActiveState(): void {
    this.syncing = true
    if (this.activeButton) {
      this.activeButton.toggle(this.cachedActive)
    }
    this.applyActiveLabels()
    this.syncing = false
  }

  private applyActiveLabels(): void {
    if (this.activeContent) {
      this.activeContent.text = this.cachedActive ? "Active" : "Bypass"
    }
  }

  private applyIntensity(silent: boolean): void {
    const percent = this.cachedIntensity
    if (this.intensityValue) {
      this.intensityValue.text = this.formatPercent(percent)
    }
    if (this.intensitySlider && !this.intensitySlider.isDragging) {
      this.syncing = true
      if (silent) {
        this.intensitySlider.resetToValue(percent / 100)
      } else {
        this.intensitySlider.updateCurrentValue(percent / 100, false)
      }
      this.syncing = false
    }
  }

  private applyReorderAvailability(): void {
    if (this.moveLeftButton) {
      this.moveLeftButton.inactive = !this.cachedCanMoveLeft
    }
    if (this.moveRightButton) {
      this.moveRightButton.inactive = !this.cachedCanMoveRight
    }
  }

  private applyBarVisibility(): void {
    if (!this.pedalControlBarRoot || isNull(this.pedalControlBarRoot)) {
      return
    }
    const visible = this.cachedBarVisible === true
    if (!this.built && !visible) {
      return
    }
    if (this.barFrame) {
      if (visible) {
        this.barFrame.showVisual()
      } else {
        this.barFrame.hideVisual()
      }
      compactFrameChrome(this.barFrame, this.resolvedBarSize())
    }
    this.pauseBarInput(!visible)
    if (this.pedalControlBarRoot === this.sceneObject) {
      return
    }
    this.pedalControlBarRoot.enabled = visible
  }

  private pauseBarInput(paused: boolean): void {
    if (this.activeButton) {
      this.activeButton.inputPaused = paused
    }
    if (this.intensitySlider) {
      this.intensitySlider.inputPaused = paused
    }
    if (this.moveLeftButton) {
      this.moveLeftButton.inputPaused = paused
    }
    if (this.moveRightButton) {
      this.moveRightButton.inputPaused = paused
    }
    if (this.doneButton) {
      this.doneButton.inputPaused = paused
    }
  }

  private emitIntensity(normalized: number): void {
    const percent = this.clampPercent(Math.round(normalized * 100))
    this.cachedIntensity = percent
    if (this.intensityValue) {
      this.intensityValue.text = this.formatPercent(percent)
    }
    this.intensityChangedEvent.invoke({percent: percent})
  }

  private clampPercent(percent: number): number {
    if (percent < 0) {
      return 0
    }
    if (percent > 100) {
      return 100
    }
    return percent
  }

  private formatPercent(percent: number): string {
    return Math.round(percent).toString() + "%"
  }
}
