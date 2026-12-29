// SPDX-License-Identifier: Apache-2.0
import type { ComponentClass } from "./framework/component.js";
import type { ComponentManifest } from "./schema.js";
import { ActionList } from "./components/action-list/index.js";
import actionListManifest from "./components/action-list/component.json" with { type: "json" };
import { Animation } from "./components/animation/index.js";
import animationManifest from "./components/animation/component.json" with { type: "json" };
import { Animator } from "./components/animator/index.js";
import animatorManifest from "./components/animator/component.json" with { type: "json" };
import { AspectRatioFitter } from "./components/aspect-ratio-fitter/index.js";
import aspectRatioFitterManifest from "./components/aspect-ratio-fitter/component.json" with { type: "json" };
import { AssetLibrary } from "./components/asset-library/index.js";
import assetLibraryManifest from "./components/asset-library/component.json" with { type: "json" };
import { AudioListener } from "./components/audio-listener/index.js";
import audioListenerManifest from "./components/audio-listener/component.json" with { type: "json" };
import { AudioMemory } from "./components/audio-memory/index.js";
import audioMemoryManifest from "./components/audio-memory/component.json" with { type: "json" };
import { AudioReverbZone } from "./components/audio-reverb-zone/index.js";
import audioReverbZoneManifest from "./components/audio-reverb-zone/component.json" with { type: "json" };
import { AudioSource } from "./components/audio-source/index.js";
import audioSourceManifest from "./components/audio-source/component.json" with { type: "json" };
import { AudioWebaudio } from "./components/audio-webaudio/index.js";
import audioWebaudioManifest from "./components/audio-webaudio/component.json" with { type: "json" };
import { AuthOtp } from "./components/auth-otp/index.js";
import authOtpManifest from "./components/auth-otp/component.json" with { type: "json" };
import { AuthSession } from "./components/auth-session/index.js";
import authSessionManifest from "./components/auth-session/component.json" with { type: "json" };
import { Avatar } from "./components/avatar/index.js";
import avatarManifest from "./components/avatar/component.json" with { type: "json" };
import { BlinkOnDamage } from "./components/blink-on-damage/index.js";
import blinkOnDamageManifest from "./components/blink-on-damage/component.json" with { type: "json" };
import { Bounds } from "./components/bounds/index.js";
import boundsManifest from "./components/bounds/component.json" with { type: "json" };
import { Bounty } from "./components/bounty/index.js";
import bountyManifest from "./components/bounty/component.json" with { type: "json" };
import { Button } from "./components/button/index.js";
import buttonManifest from "./components/button/component.json" with { type: "json" };
import { ButtonGroup } from "./components/button-group/index.js";
import buttonGroupManifest from "./components/button-group/component.json" with { type: "json" };
import { Calendar } from "./components/calendar/index.js";
import calendarManifest from "./components/calendar/component.json" with { type: "json" };
import { Camera } from "./components/camera/index.js";
import cameraManifest from "./components/camera/component.json" with { type: "json" };
import { CameraRig } from "./components/camera-rig/index.js";
import cameraRigManifest from "./components/camera-rig/component.json" with { type: "json" };
import { CanvasGroup } from "./components/canvas-group/index.js";
import canvasGroupManifest from "./components/canvas-group/component.json" with { type: "json" };
import { CharacterController } from "./components/character-controller/index.js";
import characterControllerManifest from "./components/character-controller/component.json" with { type: "json" };
import { CheckBox } from "./components/check-box/index.js";
import checkBoxManifest from "./components/check-box/component.json" with { type: "json" };
import { Clipboard } from "./components/clipboard/index.js";
import clipboardManifest from "./components/clipboard/component.json" with { type: "json" };
import { Collider } from "./components/collider/index.js";
import colliderManifest from "./components/collider/component.json" with { type: "json" };
import { ColorPicker } from "./components/color-picker/index.js";
import colorPickerManifest from "./components/color-picker/component.json" with { type: "json" };
import { ComboBox } from "./components/combo-box/index.js";
import comboBoxManifest from "./components/combo-box/component.json" with { type: "json" };
import { Constraint } from "./components/constraint/index.js";
import constraintManifest from "./components/constraint/component.json" with { type: "json" };
import { ContentSizeFitter } from "./components/content-size-fitter/index.js";
import contentSizeFitterManifest from "./components/content-size-fitter/component.json" with { type: "json" };
import { Control } from "./components/control/index.js";
import controlManifest from "./components/control/component.json" with { type: "json" };
import { DataLink } from "./components/data-link/index.js";
import dataLinkManifest from "./components/data-link/component.json" with { type: "json" };
import { DatabaseDynamodb } from "./components/database-dynamodb/index.js";
import databaseDynamodbManifest from "./components/database-dynamodb/component.json" with { type: "json" };
import { DatabaseMemory } from "./components/database-memory/index.js";
import databaseMemoryManifest from "./components/database-memory/component.json" with { type: "json" };
import { Dataset } from "./components/dataset/index.js";
import datasetManifest from "./components/dataset/component.json" with { type: "json" };
import { DatePicker } from "./components/date-picker/index.js";
import datePickerManifest from "./components/date-picker/component.json" with { type: "json" };
import { DestroyOnHit } from "./components/destroy-on-hit/index.js";
import destroyOnHitManifest from "./components/destroy-on-hit/component.json" with { type: "json" };
import { DeviceCamera } from "./components/device-camera/index.js";
import deviceCameraManifest from "./components/device-camera/component.json" with { type: "json" };
import { DocumentTree } from "./components/document-tree/index.js";
import documentTreeManifest from "./components/document-tree/component.json" with { type: "json" };
import { DocxCodec } from "./components/docx-codec/index.js";
import docxCodecManifest from "./components/docx-codec/component.json" with { type: "json" };
import { Edit } from "./components/edit/index.js";
import editManifest from "./components/edit/component.json" with { type: "json" };
import { Effect } from "./components/effect/index.js";
import effectManifest from "./components/effect/component.json" with { type: "json" };
import { Effector } from "./components/effector/index.js";
import effectorManifest from "./components/effector/component.json" with { type: "json" };
import { EmailMemory } from "./components/email-memory/index.js";
import emailMemoryManifest from "./components/email-memory/component.json" with { type: "json" };
import { EmailSes } from "./components/email-ses/index.js";
import emailSesManifest from "./components/email-ses/component.json" with { type: "json" };
import { EventSystem } from "./components/event-system/index.js";
import eventSystemManifest from "./components/event-system/component.json" with { type: "json" };
import { EventTrigger } from "./components/event-trigger/index.js";
import eventTriggerManifest from "./components/event-trigger/component.json" with { type: "json" };
import { FileDownload } from "./components/file-download/index.js";
import fileDownloadManifest from "./components/file-download/component.json" with { type: "json" };
import { FilePick } from "./components/file-pick/index.js";
import filePickManifest from "./components/file-pick/component.json" with { type: "json" };
import { FindDialog } from "./components/find-dialog/index.js";
import findDialogManifest from "./components/find-dialog/component.json" with { type: "json" };
import { FireAtTarget } from "./components/fire-at-target/index.js";
import fireAtTargetManifest from "./components/fire-at-target/component.json" with { type: "json" };
import { FireOnInput } from "./components/fire-on-input/index.js";
import fireOnInputManifest from "./components/fire-on-input/component.json" with { type: "json" };
import { Form } from "./components/form/index.js";
import formManifest from "./components/form/component.json" with { type: "json" };
import { FrontMatterCodec } from "./components/front-matter-codec/index.js";
import frontMatterCodecManifest from "./components/front-matter-codec/component.json" with { type: "json" };
import { Grid } from "./components/grid/index.js";
import gridManifest from "./components/grid/component.json" with { type: "json" };
import { GrowAndFade } from "./components/grow-and-fade/index.js";
import growAndFadeManifest from "./components/grow-and-fade/component.json" with { type: "json" };
import { Health } from "./components/health/index.js";
import healthManifest from "./components/health/component.json" with { type: "json" };
import { HtmlPageWriter } from "./components/html-page-writer/index.js";
import htmlPageWriterManifest from "./components/html-page-writer/component.json" with { type: "json" };
import { HttpFetch } from "./components/http-fetch/index.js";
import httpFetchManifest from "./components/http-fetch/component.json" with { type: "json" };
import { HttpLambda } from "./components/http-lambda/index.js";
import httpLambdaManifest from "./components/http-lambda/component.json" with { type: "json" };
import { HttpMemory } from "./components/http-memory/index.js";
import httpMemoryManifest from "./components/http-memory/component.json" with { type: "json" };
import { HttpServer } from "./components/http-server/index.js";
import httpServerManifest from "./components/http-server/component.json" with { type: "json" };
import { Image } from "./components/image/index.js";
import imageManifest from "./components/image/component.json" with { type: "json" };
import { ImageList } from "./components/image-list/index.js";
import imageListManifest from "./components/image-list/component.json" with { type: "json" };
import { InputKeyboard } from "./components/input-keyboard/index.js";
import inputKeyboardManifest from "./components/input-keyboard/component.json" with { type: "json" };
import { InputMover } from "./components/input-mover/index.js";
import inputMoverManifest from "./components/input-mover/component.json" with { type: "json" };
import { InputScripted } from "./components/input-scripted/index.js";
import inputScriptedManifest from "./components/input-scripted/component.json" with { type: "json" };
import { Joint } from "./components/joint/index.js";
import jointManifest from "./components/joint/component.json" with { type: "json" };
import { KanbanBoard } from "./components/kanban-board/index.js";
import kanbanBoardManifest from "./components/kanban-board/component.json" with { type: "json" };
import { Label } from "./components/label/index.js";
import labelManifest from "./components/label/component.json" with { type: "json" };
import { Light } from "./components/light/index.js";
import lightManifest from "./components/light/component.json" with { type: "json" };
import { LineRenderer } from "./components/line-renderer/index.js";
import lineRendererManifest from "./components/line-renderer/component.json" with { type: "json" };
import { ListBox } from "./components/list-box/index.js";
import listBoxManifest from "./components/list-box/component.json" with { type: "json" };
import { LlmMemory } from "./components/llm-memory/index.js";
import llmMemoryManifest from "./components/llm-memory/component.json" with { type: "json" };
import { LlmOpenai } from "./components/llm-openai/index.js";
import llmOpenaiManifest from "./components/llm-openai/component.json" with { type: "json" };
import { LocationSensor } from "./components/location-sensor/index.js";
import locationSensorManifest from "./components/location-sensor/component.json" with { type: "json" };
import { LodGroup } from "./components/lod-group/index.js";
import lodGroupManifest from "./components/lod-group/component.json" with { type: "json" };
import { Mask } from "./components/mask/index.js";
import maskManifest from "./components/mask/component.json" with { type: "json" };
import { McpServer } from "./components/mcp-server/index.js";
import mcpServerManifest from "./components/mcp-server/component.json" with { type: "json" };
import { MediaPlayer } from "./components/media-player/index.js";
import mediaPlayerManifest from "./components/media-player/component.json" with { type: "json" };
import { Memo } from "./components/memo/index.js";
import memoManifest from "./components/memo/component.json" with { type: "json" };
import { Menu } from "./components/menu/index.js";
import menuManifest from "./components/menu/component.json" with { type: "json" };
import { MessageDialog } from "./components/message-dialog/index.js";
import messageDialogManifest from "./components/message-dialog/component.json" with { type: "json" };
import { Modal } from "./components/modal/index.js";
import modalManifest from "./components/modal/component.json" with { type: "json" };
import { MotionSensor } from "./components/motion-sensor/index.js";
import motionSensorManifest from "./components/motion-sensor/component.json" with { type: "json" };
import { NavAgent } from "./components/nav-agent/index.js";
import navAgentManifest from "./components/nav-agent/component.json" with { type: "json" };
import { NavLink } from "./components/nav-link/index.js";
import navLinkManifest from "./components/nav-link/component.json" with { type: "json" };
import { NavMesh } from "./components/nav-mesh/index.js";
import navMeshManifest from "./components/nav-mesh/component.json" with { type: "json" };
import { NavObstacle } from "./components/nav-obstacle/index.js";
import navObstacleManifest from "./components/nav-obstacle/component.json" with { type: "json" };
import { OfflineShell } from "./components/offline-shell/index.js";
import offlineShellManifest from "./components/offline-shell/component.json" with { type: "json" };
import { OleDocReader } from "./components/ole-doc-reader/index.js";
import oleDocReaderManifest from "./components/ole-doc-reader/component.json" with { type: "json" };
import { OoxmlPackageCodec } from "./components/ooxml-package/index.js";
import ooxmlPackageManifest from "./components/ooxml-package/component.json" with { type: "json" };
import { OrientationSensor } from "./components/orientation-sensor/index.js";
import orientationSensorManifest from "./components/orientation-sensor/component.json" with { type: "json" };
import { PaintBox } from "./components/paint-box/index.js";
import paintBoxManifest from "./components/paint-box/component.json" with { type: "json" };
import { Panel } from "./components/panel/index.js";
import panelManifest from "./components/panel/component.json" with { type: "json" };
import { ParticleSystem } from "./components/particle-system/index.js";
import particleSystemManifest from "./components/particle-system/component.json" with { type: "json" };
import { PhysicsRaycaster } from "./components/physics-raycaster/index.js";
import physicsRaycasterManifest from "./components/physics-raycaster/component.json" with { type: "json" };
import { PhysicsWorld } from "./components/physics-world/index.js";
import physicsWorldManifest from "./components/physics-world/component.json" with { type: "json" };
import { PlayableDirector } from "./components/playable-director/index.js";
import playableDirectorManifest from "./components/playable-director/component.json" with { type: "json" };
import { Print } from "./components/print/index.js";
import printManifest from "./components/print/component.json" with { type: "json" };
import { ProgramHost } from "./components/program-host/index.js";
import programHostManifest from "./components/program-host/component.json" with { type: "json" };
import { Progress } from "./components/progress/index.js";
import progressManifest from "./components/progress/component.json" with { type: "json" };
import { PropertyGrid } from "./components/property-grid/index.js";
import propertyGridManifest from "./components/property-grid/component.json" with { type: "json" };
import { RadioButton } from "./components/radio-button/index.js";
import radioButtonManifest from "./components/radio-button/component.json" with { type: "json" };
import { RadioGroup } from "./components/radio-group/index.js";
import radioGroupManifest from "./components/radio-group/component.json" with { type: "json" };
import { Random } from "./components/random/index.js";
import randomManifest from "./components/random/component.json" with { type: "json" };
import { RenderSettings } from "./components/render-settings/index.js";
import renderSettingsManifest from "./components/render-settings/component.json" with { type: "json" };
import { RendererMemory } from "./components/renderer-memory/index.js";
import rendererMemoryManifest from "./components/renderer-memory/component.json" with { type: "json" };
import { RendererThree } from "./components/renderer-three/index.js";
import rendererThreeManifest from "./components/renderer-three/component.json" with { type: "json" };
import { RestClient } from "./components/rest-client/index.js";
import restClientManifest from "./components/rest-client/component.json" with { type: "json" };
import { RichTextEditor } from "./components/rich-text-editor/index.js";
import richTextEditorManifest from "./components/rich-text-editor/component.json" with { type: "json" };
import { Rigidbody } from "./components/rigidbody/index.js";
import rigidbodyManifest from "./components/rigidbody/component.json" with { type: "json" };
import { ScheduleView } from "./components/schedule-view/index.js";
import scheduleViewManifest from "./components/schedule-view/component.json" with { type: "json" };
import { ScoreKeeper } from "./components/score-keeper/index.js";
import scoreKeeperManifest from "./components/score-keeper/component.json" with { type: "json" };
import { Shape } from "./components/shape/index.js";
import shapeManifest from "./components/shape/component.json" with { type: "json" };
import { ShapeRenderer } from "./components/shape-renderer/index.js";
import shapeRendererManifest from "./components/shape-renderer/component.json" with { type: "json" };
import { SineMotion } from "./components/sine-motion/index.js";
import sineMotionManifest from "./components/sine-motion/component.json" with { type: "json" };
import { Slider } from "./components/slider/index.js";
import sliderManifest from "./components/slider/component.json" with { type: "json" };
import { Smtp } from "./components/smtp/index.js";
import smtpManifest from "./components/smtp/component.json" with { type: "json" };
import { SpawnOnDeath } from "./components/spawn-on-death/index.js";
import spawnOnDeathManifest from "./components/spawn-on-death/component.json" with { type: "json" };
import { Spawner } from "./components/spawner/index.js";
import spawnerManifest from "./components/spawner/component.json" with { type: "json" };
import { Spin } from "./components/spin/index.js";
import spinManifest from "./components/spin/component.json" with { type: "json" };
import { Spline } from "./components/spline/index.js";
import splineManifest from "./components/spline/component.json" with { type: "json" };
import { SplineAnimate } from "./components/spline-animate/index.js";
import splineAnimateManifest from "./components/spline-animate/component.json" with { type: "json" };
import { Splitter } from "./components/splitter/index.js";
import splitterManifest from "./components/splitter/component.json" with { type: "json" };
import { StageCss3d } from "./components/stage-css3d/index.js";
import stageCss3dManifest from "./components/stage-css3d/component.json" with { type: "json" };
import { Starfield } from "./components/starfield/index.js";
import starfieldManifest from "./components/starfield/component.json" with { type: "json" };
import { StatusBar } from "./components/status-bar/index.js";
import statusBarManifest from "./components/status-bar/component.json" with { type: "json" };
import { StorageFs } from "./components/storage-fs/index.js";
import storageFsManifest from "./components/storage-fs/component.json" with { type: "json" };
import { StorageIndexedDb } from "./components/storage-indexeddb/index.js";
import storageIndexeddbManifest from "./components/storage-indexeddb/component.json" with { type: "json" };
import { StorageMemory } from "./components/storage-memory/index.js";
import storageMemoryManifest from "./components/storage-memory/component.json" with { type: "json" };
import { StorageOpfs } from "./components/storage-opfs/index.js";
import storageOpfsManifest from "./components/storage-opfs/component.json" with { type: "json" };
import { StorageS3 } from "./components/storage-s3/index.js";
import storageS3Manifest from "./components/storage-s3/component.json" with { type: "json" };
import { Tabs } from "./components/tabs/index.js";
import tabsManifest from "./components/tabs/component.json" with { type: "json" };
import { TcpClient } from "./components/tcp-client/index.js";
import tcpClientManifest from "./components/tcp-client/component.json" with { type: "json" };
import { TcpServer } from "./components/tcp-server/index.js";
import tcpServerManifest from "./components/tcp-server/component.json" with { type: "json" };
import { Terrain } from "./components/terrain/index.js";
import terrainManifest from "./components/terrain/component.json" with { type: "json" };
import { TextSearch } from "./components/text-search/index.js";
import textSearchManifest from "./components/text-search/component.json" with { type: "json" };
import { Tilemap } from "./components/tilemap/index.js";
import tilemapManifest from "./components/tilemap/component.json" with { type: "json" };
import { Timer } from "./components/timer/index.js";
import timerManifest from "./components/timer/component.json" with { type: "json" };
import { Toast } from "./components/toast/index.js";
import toastManifest from "./components/toast/component.json" with { type: "json" };
import { ToggleGroup } from "./components/toggle-group/index.js";
import toggleGroupManifest from "./components/toggle-group/component.json" with { type: "json" };
import { Transform } from "./components/transform/index.js";
import transformManifest from "./components/transform/component.json" with { type: "json" };
import { TreeView } from "./components/tree-view/index.js";
import treeViewManifest from "./components/tree-view/component.json" with { type: "json" };
import { Udp } from "./components/udp/index.js";
import udpManifest from "./components/udp/component.json" with { type: "json" };
import { UiDom } from "./components/ui-dom/index.js";
import uiDomManifest from "./components/ui-dom/component.json" with { type: "json" };
import { UiMemory } from "./components/ui-memory/index.js";
import uiMemoryManifest from "./components/ui-memory/component.json" with { type: "json" };
import { Velocity } from "./components/velocity/index.js";
import velocityManifest from "./components/velocity/component.json" with { type: "json" };
import { Viewport3d } from "./components/viewport-3d/index.js";
import viewport3dManifest from "./components/viewport-3d/component.json" with { type: "json" };
import { Weapon } from "./components/weapon/index.js";
import weaponManifest from "./components/weapon/component.json" with { type: "json" };
import { WebSocketClient } from "./components/web-socket/index.js";
import webSocketManifest from "./components/web-socket/component.json" with { type: "json" };
import { WindZone } from "./components/wind-zone/index.js";
import windZoneManifest from "./components/wind-zone/component.json" with { type: "json" };
import { XmlCodec } from "./components/xml-codec/index.js";
import xmlCodecManifest from "./components/xml-codec/component.json" with { type: "json" };
import { ZipCodec } from "./components/zip-codec/index.js";
import zipCodecManifest from "./components/zip-codec/component.json" with { type: "json" };

export type CatalogEntry = { manifest: ComponentManifest; type: ComponentClass };

/**
 * Every component in the catalog, by name. Used by the validator and tests (it imports browser-only and
 * Node-only components, so apps should import the components they need directly, never this file).
 * Generated by tools/generate-catalog.mjs.
 */
export const catalog: Record<string, CatalogEntry> = {
  "action-list": { manifest: actionListManifest as ComponentManifest, type: ActionList },
  "animation": { manifest: animationManifest as ComponentManifest, type: Animation },
  "animator": { manifest: animatorManifest as ComponentManifest, type: Animator },
  "aspect-ratio-fitter": { manifest: aspectRatioFitterManifest as ComponentManifest, type: AspectRatioFitter },
  "asset-library": { manifest: assetLibraryManifest as ComponentManifest, type: AssetLibrary },
  "audio-listener": { manifest: audioListenerManifest as ComponentManifest, type: AudioListener },
  "audio-memory": { manifest: audioMemoryManifest as ComponentManifest, type: AudioMemory },
  "audio-reverb-zone": { manifest: audioReverbZoneManifest as ComponentManifest, type: AudioReverbZone },
  "audio-source": { manifest: audioSourceManifest as ComponentManifest, type: AudioSource },
  "audio-webaudio": { manifest: audioWebaudioManifest as ComponentManifest, type: AudioWebaudio },
  "auth-otp": { manifest: authOtpManifest as ComponentManifest, type: AuthOtp },
  "auth-session": { manifest: authSessionManifest as ComponentManifest, type: AuthSession },
  "avatar": { manifest: avatarManifest as ComponentManifest, type: Avatar },
  "blink-on-damage": { manifest: blinkOnDamageManifest as ComponentManifest, type: BlinkOnDamage },
  "bounds": { manifest: boundsManifest as ComponentManifest, type: Bounds },
  "bounty": { manifest: bountyManifest as ComponentManifest, type: Bounty },
  "button": { manifest: buttonManifest as ComponentManifest, type: Button },
  "button-group": { manifest: buttonGroupManifest as ComponentManifest, type: ButtonGroup },
  "calendar": { manifest: calendarManifest as ComponentManifest, type: Calendar },
  "camera": { manifest: cameraManifest as ComponentManifest, type: Camera },
  "camera-rig": { manifest: cameraRigManifest as ComponentManifest, type: CameraRig },
  "canvas-group": { manifest: canvasGroupManifest as ComponentManifest, type: CanvasGroup },
  "character-controller": { manifest: characterControllerManifest as ComponentManifest, type: CharacterController },
  "check-box": { manifest: checkBoxManifest as ComponentManifest, type: CheckBox },
  "clipboard": { manifest: clipboardManifest as ComponentManifest, type: Clipboard },
  "collider": { manifest: colliderManifest as ComponentManifest, type: Collider },
  "color-picker": { manifest: colorPickerManifest as ComponentManifest, type: ColorPicker },
  "combo-box": { manifest: comboBoxManifest as ComponentManifest, type: ComboBox },
  "constraint": { manifest: constraintManifest as ComponentManifest, type: Constraint },
  "content-size-fitter": { manifest: contentSizeFitterManifest as ComponentManifest, type: ContentSizeFitter },
  "control": { manifest: controlManifest as ComponentManifest, type: Control },
  "data-link": { manifest: dataLinkManifest as ComponentManifest, type: DataLink },
  "database-dynamodb": { manifest: databaseDynamodbManifest as ComponentManifest, type: DatabaseDynamodb },
  "database-memory": { manifest: databaseMemoryManifest as ComponentManifest, type: DatabaseMemory },
  "dataset": { manifest: datasetManifest as ComponentManifest, type: Dataset },
  "date-picker": { manifest: datePickerManifest as ComponentManifest, type: DatePicker },
  "destroy-on-hit": { manifest: destroyOnHitManifest as ComponentManifest, type: DestroyOnHit },
  "device-camera": { manifest: deviceCameraManifest as ComponentManifest, type: DeviceCamera },
  "document-tree": { manifest: documentTreeManifest as ComponentManifest, type: DocumentTree },
  "docx-codec": { manifest: docxCodecManifest as ComponentManifest, type: DocxCodec },
  "edit": { manifest: editManifest as ComponentManifest, type: Edit },
  "effect": { manifest: effectManifest as ComponentManifest, type: Effect },
  "effector": { manifest: effectorManifest as ComponentManifest, type: Effector },
  "email-memory": { manifest: emailMemoryManifest as ComponentManifest, type: EmailMemory },
  "email-ses": { manifest: emailSesManifest as ComponentManifest, type: EmailSes },
  "event-system": { manifest: eventSystemManifest as ComponentManifest, type: EventSystem },
  "event-trigger": { manifest: eventTriggerManifest as ComponentManifest, type: EventTrigger },
  "file-download": { manifest: fileDownloadManifest as ComponentManifest, type: FileDownload },
  "file-pick": { manifest: filePickManifest as ComponentManifest, type: FilePick },
  "find-dialog": { manifest: findDialogManifest as ComponentManifest, type: FindDialog },
  "fire-at-target": { manifest: fireAtTargetManifest as ComponentManifest, type: FireAtTarget },
  "fire-on-input": { manifest: fireOnInputManifest as ComponentManifest, type: FireOnInput },
  "form": { manifest: formManifest as ComponentManifest, type: Form },
  "front-matter-codec": { manifest: frontMatterCodecManifest as ComponentManifest, type: FrontMatterCodec },
  "grid": { manifest: gridManifest as ComponentManifest, type: Grid },
  "grow-and-fade": { manifest: growAndFadeManifest as ComponentManifest, type: GrowAndFade },
  "health": { manifest: healthManifest as ComponentManifest, type: Health },
  "html-page-writer": { manifest: htmlPageWriterManifest as ComponentManifest, type: HtmlPageWriter },
  "http-fetch": { manifest: httpFetchManifest as ComponentManifest, type: HttpFetch },
  "http-lambda": { manifest: httpLambdaManifest as ComponentManifest, type: HttpLambda },
  "http-memory": { manifest: httpMemoryManifest as ComponentManifest, type: HttpMemory },
  "http-server": { manifest: httpServerManifest as ComponentManifest, type: HttpServer },
  "image": { manifest: imageManifest as ComponentManifest, type: Image },
  "image-list": { manifest: imageListManifest as ComponentManifest, type: ImageList },
  "input-keyboard": { manifest: inputKeyboardManifest as ComponentManifest, type: InputKeyboard },
  "input-mover": { manifest: inputMoverManifest as ComponentManifest, type: InputMover },
  "input-scripted": { manifest: inputScriptedManifest as ComponentManifest, type: InputScripted },
  "joint": { manifest: jointManifest as ComponentManifest, type: Joint },
  "kanban-board": { manifest: kanbanBoardManifest as ComponentManifest, type: KanbanBoard },
  "label": { manifest: labelManifest as ComponentManifest, type: Label },
  "light": { manifest: lightManifest as ComponentManifest, type: Light },
  "line-renderer": { manifest: lineRendererManifest as ComponentManifest, type: LineRenderer },
  "list-box": { manifest: listBoxManifest as ComponentManifest, type: ListBox },
  "llm-memory": { manifest: llmMemoryManifest as ComponentManifest, type: LlmMemory },
  "llm-openai": { manifest: llmOpenaiManifest as ComponentManifest, type: LlmOpenai },
  "location-sensor": { manifest: locationSensorManifest as ComponentManifest, type: LocationSensor },
  "lod-group": { manifest: lodGroupManifest as ComponentManifest, type: LodGroup },
  "mask": { manifest: maskManifest as ComponentManifest, type: Mask },
  "mcp-server": { manifest: mcpServerManifest as ComponentManifest, type: McpServer },
  "media-player": { manifest: mediaPlayerManifest as ComponentManifest, type: MediaPlayer },
  "memo": { manifest: memoManifest as ComponentManifest, type: Memo },
  "menu": { manifest: menuManifest as ComponentManifest, type: Menu },
  "message-dialog": { manifest: messageDialogManifest as ComponentManifest, type: MessageDialog },
  "modal": { manifest: modalManifest as ComponentManifest, type: Modal },
  "motion-sensor": { manifest: motionSensorManifest as ComponentManifest, type: MotionSensor },
  "nav-agent": { manifest: navAgentManifest as ComponentManifest, type: NavAgent },
  "nav-link": { manifest: navLinkManifest as ComponentManifest, type: NavLink },
  "nav-mesh": { manifest: navMeshManifest as ComponentManifest, type: NavMesh },
  "nav-obstacle": { manifest: navObstacleManifest as ComponentManifest, type: NavObstacle },
  "offline-shell": { manifest: offlineShellManifest as ComponentManifest, type: OfflineShell },
  "ole-doc-reader": { manifest: oleDocReaderManifest as ComponentManifest, type: OleDocReader },
  "ooxml-package": { manifest: ooxmlPackageManifest as ComponentManifest, type: OoxmlPackageCodec },
  "orientation-sensor": { manifest: orientationSensorManifest as ComponentManifest, type: OrientationSensor },
  "paint-box": { manifest: paintBoxManifest as ComponentManifest, type: PaintBox },
  "panel": { manifest: panelManifest as ComponentManifest, type: Panel },
  "particle-system": { manifest: particleSystemManifest as ComponentManifest, type: ParticleSystem },
  "physics-raycaster": { manifest: physicsRaycasterManifest as ComponentManifest, type: PhysicsRaycaster },
  "physics-world": { manifest: physicsWorldManifest as ComponentManifest, type: PhysicsWorld },
  "playable-director": { manifest: playableDirectorManifest as ComponentManifest, type: PlayableDirector },
  "print": { manifest: printManifest as ComponentManifest, type: Print },
  "program-host": { manifest: programHostManifest as ComponentManifest, type: ProgramHost },
  "progress": { manifest: progressManifest as ComponentManifest, type: Progress },
  "property-grid": { manifest: propertyGridManifest as ComponentManifest, type: PropertyGrid },
  "radio-button": { manifest: radioButtonManifest as ComponentManifest, type: RadioButton },
  "radio-group": { manifest: radioGroupManifest as ComponentManifest, type: RadioGroup },
  "random": { manifest: randomManifest as ComponentManifest, type: Random },
  "render-settings": { manifest: renderSettingsManifest as ComponentManifest, type: RenderSettings },
  "renderer-memory": { manifest: rendererMemoryManifest as ComponentManifest, type: RendererMemory },
  "renderer-three": { manifest: rendererThreeManifest as ComponentManifest, type: RendererThree },
  "rest-client": { manifest: restClientManifest as ComponentManifest, type: RestClient },
  "rich-text-editor": { manifest: richTextEditorManifest as ComponentManifest, type: RichTextEditor },
  "rigidbody": { manifest: rigidbodyManifest as ComponentManifest, type: Rigidbody },
  "schedule-view": { manifest: scheduleViewManifest as ComponentManifest, type: ScheduleView },
  "score-keeper": { manifest: scoreKeeperManifest as ComponentManifest, type: ScoreKeeper },
  "shape": { manifest: shapeManifest as ComponentManifest, type: Shape },
  "shape-renderer": { manifest: shapeRendererManifest as ComponentManifest, type: ShapeRenderer },
  "sine-motion": { manifest: sineMotionManifest as ComponentManifest, type: SineMotion },
  "slider": { manifest: sliderManifest as ComponentManifest, type: Slider },
  "smtp": { manifest: smtpManifest as ComponentManifest, type: Smtp },
  "spawn-on-death": { manifest: spawnOnDeathManifest as ComponentManifest, type: SpawnOnDeath },
  "spawner": { manifest: spawnerManifest as ComponentManifest, type: Spawner },
  "spin": { manifest: spinManifest as ComponentManifest, type: Spin },
  "spline": { manifest: splineManifest as ComponentManifest, type: Spline },
  "spline-animate": { manifest: splineAnimateManifest as ComponentManifest, type: SplineAnimate },
  "splitter": { manifest: splitterManifest as ComponentManifest, type: Splitter },
  "stage-css3d": { manifest: stageCss3dManifest as ComponentManifest, type: StageCss3d },
  "starfield": { manifest: starfieldManifest as ComponentManifest, type: Starfield },
  "status-bar": { manifest: statusBarManifest as ComponentManifest, type: StatusBar },
  "storage-fs": { manifest: storageFsManifest as ComponentManifest, type: StorageFs },
  "storage-indexeddb": { manifest: storageIndexeddbManifest as ComponentManifest, type: StorageIndexedDb },
  "storage-memory": { manifest: storageMemoryManifest as ComponentManifest, type: StorageMemory },
  "storage-opfs": { manifest: storageOpfsManifest as ComponentManifest, type: StorageOpfs },
  "storage-s3": { manifest: storageS3Manifest as ComponentManifest, type: StorageS3 },
  "tabs": { manifest: tabsManifest as ComponentManifest, type: Tabs },
  "tcp-client": { manifest: tcpClientManifest as ComponentManifest, type: TcpClient },
  "tcp-server": { manifest: tcpServerManifest as ComponentManifest, type: TcpServer },
  "terrain": { manifest: terrainManifest as ComponentManifest, type: Terrain },
  "text-search": { manifest: textSearchManifest as ComponentManifest, type: TextSearch },
  "tilemap": { manifest: tilemapManifest as ComponentManifest, type: Tilemap },
  "timer": { manifest: timerManifest as ComponentManifest, type: Timer },
  "toast": { manifest: toastManifest as ComponentManifest, type: Toast },
  "toggle-group": { manifest: toggleGroupManifest as ComponentManifest, type: ToggleGroup },
  "transform": { manifest: transformManifest as ComponentManifest, type: Transform },
  "tree-view": { manifest: treeViewManifest as ComponentManifest, type: TreeView },
  "udp": { manifest: udpManifest as ComponentManifest, type: Udp },
  "ui-dom": { manifest: uiDomManifest as ComponentManifest, type: UiDom },
  "ui-memory": { manifest: uiMemoryManifest as ComponentManifest, type: UiMemory },
  "velocity": { manifest: velocityManifest as ComponentManifest, type: Velocity },
  "viewport-3d": { manifest: viewport3dManifest as ComponentManifest, type: Viewport3d },
  "weapon": { manifest: weaponManifest as ComponentManifest, type: Weapon },
  "web-socket": { manifest: webSocketManifest as ComponentManifest, type: WebSocketClient },
  "wind-zone": { manifest: windZoneManifest as ComponentManifest, type: WindZone },
  "xml-codec": { manifest: xmlCodecManifest as ComponentManifest, type: XmlCodec },
  "zip-codec": { manifest: zipCodecManifest as ComponentManifest, type: ZipCodec },
};

export function listComponents(): string[] {
  return Object.keys(catalog);
}
