# CLAUDE.md

이 저장소에서 작업할 때 따르는 개발 방식과 규칙입니다. 코드 규약의 원문은 [`ARCHITECTURE.md`](ARCHITECTURE.md)입니다. 이 문서와 다르면 `ARCHITECTURE.md`를 따른다.

## 이 프레임워크의 목적

수많은 바이브 코더가 코딩을 AI에게 맡기는데, AI는 앱마다 같은 코드를 수없이 다시 만든다. Vibe Prefab은 선배들에게 물려받은 OOP라는 레거시로 이를 개선한다.
재사용 가능한 코드를 모두 Component로 묶어 두고, 바이브 코딩 때 AI가 필요한 객체를 조합해 서비스를 만들게 한다. 그래서 바이브 코딩의 토큰 소모량을 줄이고 AI 코딩의 효율을 높이는 것이 목적이다.
모든 작업은 이 목적에 맞춘다: **AI가 레포를 한 번 훑고 바로 Component를 골라 조합할 수 있어야 한다.**

- AI용 진입점은 `llms.txt`, 앱 조립 안내는 `docs/ai-guide.md`(손으로 쓴다)다.
- 앱을 새 태그로 올리는 안내는 `docs/migration.md`(손으로 쓴다)다. 버전마다 무엇이 깨지고 대신 무엇을 쓰는지, 순서를 적는다.
  Component의 공개 API를 바꾸면(action·property·이벤트를 없애거나 이름을 바꾸거나, 앱이 저장할 수 있는 데이터 모양을 바꾸면) 같은 PR에서 다음 버전 절에 그 내용을 추가한다.
- `docs/components.md`, `docs/components/<name>.md`, `docs/interfaces.md`, `llms-full.txt`는 `tools/generate-docs.mjs`가 manifest와 인터페이스 정의로 만든다. 손으로 고치지 않는다.
  Component나 인터페이스를 바꾸면 `npm run docs:generate`를 실행해 함께 커밋한다. `npm test`가 최신인지 검사한다.
- 문서의 품질은 manifest의 설명(JSDoc)에서 나온다. Component·property·action마다 무엇을 하는지 한 문장으로 분명히 쓰고, `@tags`를 단다.
- Component가 다른 Component를 기본 주소로 찾게 하면(`Address` property의 기본값), 생성기가 "어디에 두는지"를 계산한다. 이름이나 인터페이스로 찾을 수 없는 키를 새로 쓰면 `KEY_ALIASES`에 추가한다.

## 저장소 구성과 라이선스

- 이 저장소(**Vibe Prefab**, 바이브 코딩용 프리팹)는 **프레임워크만** 담는다: framework, interfaces, 범용 Component 카탈로그, 공통 빌드 도구(`tools/`), 벤치마크 검증용 예제(`examples/`).
- 프레임워크로 만드는 **앱은 각자의 저장소**에 둔다. 앱 저장소는 이 패키지(`vibe-prefab`)를 의존성으로 받아 쓰고, 비공개·상용으로 운영할 수 있다. 방법은 [`docs/building-apps.md`](docs/building-apps.md)와 [`templates/app/`](templates/app/)에 있다.
- 라이선스는 **Apache License 2.0**(`LICENSE`), 저작권 고지는 `NOTICE`다. 저작권자는 Brandon Chung.
- 새 `.ts`·`.mjs` 파일은 첫 줄에 `// SPDX-License-Identifier: Apache-2.0`를 둔다(`tools/license-headers.test.mjs`가 검사한다).
- `framework/component.ts` 맨 위의 `/*! @license … */` 주석은 지우지 않는다. 앱을 단일 HTML로 빌드할 때 이 고지가 번들에 함께 들어간다(`tools/single-html.mjs`의 `legalComments: "eof"`).

## 개발 방식: 탑다운 (Top-down)

모듈을 먼저 설계해 놓고 조합하는 상향식(bottom-up)이 아니라,
**최종 애플리케이션에서 출발해 필요한 만큼만 모듈로 쪼개 나가는** 방식으로 개발한다.

1. **최종 앱을 먼저 정한다.** 만들 애플리케이션 하나를 구체적인 예로 정한다.
2. **분해 계획을 세운다.** 앱을 Thing과 Component로 나누고, 어디까지 쪼갤지 정한다.
   재사용 가치가 있고 properties·actions가 명확해지는 지점에서 멈춘다.
   분해 계획은 구현 전에 사용자와 합의한다.
3. **Component로 구현한다.** 범용 Component는 이 저장소의 `languages/typescript/src/components/<name>/`에,
   앱 전용 Component는 앱 저장소의 `apps/<app>/components/<name>/`에 둔다.
   각각 `component.json` + `index.ts` + `index.test.ts`로 만들고, 범용 Component는 `catalog.ts`에 등록한다.
   `component.json`은 손으로 쓰지 않고 `tools/component-manifest.mjs`로 index.ts에서 생성하며, `catalog.ts`는 `tools/generate-catalog.mjs`로 만든다.
4. **Thing과 Program으로 조립해 최종 앱을 검증한다.** 조립은 앱 저장소의 `apps/<app>/things.ts`에 데이터로 적는다.
   앱에서 쓰려고 범용 Component를 고치거나 추가했으면, 이 저장소에 먼저 반영하고 새 태그를 만든 뒤 앱 저장소의 의존성 태그를 올린다.
5. **반복한다.** 다음 앱에서는 기존 Component를 최대한 재사용하고, 부족한 것만 추가한다.

## 개발 방식 2: 벤치마크 모드 (Benchmark)

탑다운이 아니라, 검증된 기존 제품의 컴포넌트 체계를 기준으로 Component와 Thing을 직접 만드는 방식이다.
사용자가 "벤치마킹으로 만들어라"라고 지시할 때 쓴다. 기준 제품과 매핑표는 다음과 같다.
- Delphi / C++Builder 컴포넌트 팔레트: [`docs/benchmark-delphi.md`](docs/benchmark-delphi.md), 검증 앱 `examples/component-gallery`
- Unity 내장 컴포넌트: [`docs/benchmark-unity.md`](docs/benchmark-unity.md), 검증 앱 `examples/scene-gallery`

이미 카탈로그에 있는 기능과 겹치는 원본 컴포넌트는 새로 만들지 않고, 매핑표에 기존 Component를 적는다.

1. **대상 제품의 컴포넌트를 조사해 매핑표를 만든다.** 각 원본 컴포넌트가 어느 Component(와 Thing)로 가는지,
   빠지는 것은 이유와 함께 적는다. 매핑표와 단계 구분은 구현 전에 사용자와 합의한다.
2. **원본의 거의 같은 변형들은 한 Component의 properties로 합친다.** 예: TButton / TBitBtn / TSpeedButton → `button`.
   "하나의 모듈은 하나의 코드" 규칙이 벤치마크에서도 우선한다.
3. **원본의 객체 하나는 Thing 하나다.** 공통 부분(위치, 정렬, 표시, 활성)은 공통 Component(`control`)로,
   종류별 부분은 위젯 Component로 나눈다. 원본의 이벤트(OnClick 등)는 Handler property로, 값 읽기는 회신 호출로 옮긴다.
   원본이 "기능이 추가된 변형 클래스"로 만든 것(TDBEdit = TEdit + 데이터 연동)은 기존 Thing에 Component를 하나 더 붙여 만든다(`edit` + `data-link`).
4. **플랫폼 I/O는 인터페이스 뒤에 둔다.** UI는 `ui` 인터페이스(`ui-dom`, `ui-memory`)를 통해서만 그린다.
5. **갤러리 앱으로 검증한다.** 단계마다 그 단계의 모든 Component를 쓰는 갤러리 앱(Delphi는 `examples/component-gallery`, Unity는 `examples/scene-gallery`)을 갱신한다.
   앱 테스트는 그 단계의 Component가 하나라도 빠지면 실패해야 한다. 브라우저 스모크 테스트도 함께 둔다.
6. **단계가 끝날 때마다** 매핑표의 상태를 갱신하고, 검증 후 커밋·푸시한다.

## 코드 규약: Component · Thing · Program

1. 하나 이상의 함수가 모여 이루어진 것을 **Component**라고 부른다.
2. 하나 이상의 Component로 이루어진 것을 **Thing**이라고 부른다.
3. 하나 이상의 Thing으로 이루어진 것을 **Program**이라고 부른다.
4. Component는 변수 형태인 **properties**와, 내부에서 실행되는 **actions**로 이루어진다.
   - properties = public 필드이고, 모두 기본값을 가진다. actions = public 메서드이고, payload 객체 하나를 받는다.
   - 내부 상태와 헬퍼는 반드시 `#private`으로 둔다. public으로 둔 것은 전부 계약이고, `component.json`과 정확히 일치해야 한다.
5. Component의 생성과 소멸은 TypeScript의 메모리 관리에 맡긴다. 대신 예약 함수 `start()`, `update(dt)`, `destroy()`는 Program이 자동으로 호출한다.
   - `start`: 첫 update와 첫 메시지 전에 1회
   - `update`: 매 tick
   - `destroy`: Thing이 파괴되거나 Program이 끝날 때
6. Component 간 통신은 **다른 Component의 action을 호출하는 것만** 허용한다. **return은 없다.**
   - 참조를 보관하거나 값을 반환하지 않는다. 쓰기와 읽기 모두 메시지로 요청한다.
   - 값을 읽을 때는 **회신 호출**을 쓴다. `this.replyTo("onX", context)`를 담아 요청하면, 상대가 `this.reply(reply, 값)`으로 내 `onX`를 호출해 준다.
   - 모든 호출은 Program의 **메시지 큐**(FIFO)를 거친다. 같은 step 안에서 큐가 빌 때까지 배달된다.
   - 의존 대상은 `Address` 형태의 property로 받는다. 예: `transform: { component: "transform" }`
   - 실패는 `{ error }` 회신으로 알린다.
   - Program에 요청할 수 있는 런타임 서비스는 `spawn`, `destroyThing`, `destroyTagged`, `setTimeScale`, `defer`뿐이다.

## 모듈 재사용 규칙: 하나의 모듈은 하나의 코드로 유지한다

1. **변형을 만들지 않는다.** 일부 인자가 맞지 않는다는 이유로 별도의 함수, 클래스, 래퍼, 인터페이스, 또는 "거의 같은" 새 Component를 추가하지 않는다.
2. **모듈 자체를 리팩토링한다.** 기존 Component가 새 쓰임을 자연스럽게 받아들이도록 고치고, 코드는 하나만 유지한다. 기존 사용처와 테스트는 그대로 통과해야 한다. 예: `Bounds`의 `onExit: "clamp" | "destroy"`
3. **리팩토링으로 수용되지 않으면 모듈 경계가 잘못된 것이다.** 유즈케이스마다 분기와 옵션이 쌓이면 작업을 멈춘다. 분해 경계를 다시 설계해 사용자와 합의한 뒤 진행한다.

즉, 재사용 과정은 모듈을 늘리는 과정이 아니라 **모듈 경계가 올바른지 검증하고 바로잡는 과정**이다.

## 프레임워크 우선 원칙: 부족한 것은 프레임워크에서 고친다

앱을 만들다 프레임워크의 버그나 부족한 점을 만나면, **앱에서 우회하지 않고 vibe-prefab을 고친다.** 앱은 언제나 프레임워크를 의도대로 쓴다.

1. **앱에서 우회 코드를 만들지 않는다.** 동작하지 않는 기능 대신 다른 컨트롤을 쓰거나(예: 고장 난 체크박스 대신 버튼), 프레임워크가 해야 할 일을 앱 Component가 대신하거나(예: dataset이 못 하는 집계를 앱이 직접 계산), 프레임워크 코드를 복사해 고쳐 쓰지 않는다.
2. **vibe-prefab에서 고친다.** 버그는 원인 Component를 고치고 그 버그를 잡는 테스트를 함께 넣는다. 브라우저에서만 드러나는 문제는 브라우저 스모크 테스트로 잡는다. 부족한 기능은 기존 Component를 리팩토링해 받아들인다(위의 모듈 재사용 규칙).
3. **새 태그를 만들고 앱이 그 태그를 쓴다.** 앱 저장소의 `vibe-prefab` 태그를 올리고, 앱은 고쳐진 기능을 정상적으로 쓴다.
   API가 바뀌어 앱이 깨지면 프레임워크를 앱에 맞추지 않고, 앱을 `docs/migration.md`대로 새 프레임워크에 맞춰 고친다.
4. **급하게 앱을 먼저 내야 해서 임시로 피해 가야 한다면** 사용자와 먼저 합의하고, 그 자리에 프레임워크 쪽 수정(PR)을 적어 두고, 태그가 나오면 바로 걷어낸다.

## 구조 메모

- **범용 Component**는 특정 앱의 개념을 모른다. 앱 이름이나 게임 고유 개념(notes, gunner 등)이 들어가면 앱 전용 Component다.
- **Node 전용 Component**(`platform: node`, 예: tcp-server)는 브라우저 앱에 넣지 않는다. 앱이 그런 Component를 쓸 때는 Node 쪽 Things를 별도 파일(예: 갤러리의 `node-things.ts`)로 나눠 브라우저 번들에 섞이지 않게 한다.
- **물리**는 `physics` 인터페이스 뒤에 둔다(`physics-world`). 콜라이더·리지드바디·조인트는 월드에 메시지로 등록하고, 월드는 고정 시간 간격으로 계산해 `onBodyState`·`onContact`로 알린다. 충돌 이벤트는 Unity 이름(onCollisionEnter 등)으로 Thing에 broadcast한다.
- **소리**는 `audio` 인터페이스 뒤에 둔다(`audio-webaudio`, 테스트용 `audio-memory`). 거리 감쇠·팬·그룹·리버브 계산은 `AudioMixer`(interfaces/audio.ts) 하나를 두 구현이 공유한다. 오프라인 클립은 `synthWav`로 만든 WAV data: URL을 쓴다.
  프로그램이 직접 만들어 내는 소리(게임 엔진 믹서, 에뮬레이터, 디코더)는 `audio-stream`이 열어 주는 MessagePort로 샘플을 보낸다. 포트를 Worker에 넘기면 페이지 스레드를 거치지 않는다.
- **입력**: 간단한 게임 조작은 `input-keyboard`(input 인터페이스), 화면 전체를 쓰는 게임의 원시 키·마우스(포인터 잠금)는 `input-capture`를 쓴다.
- **큰 파일**: `storage-opfs`는 Worker로 파일에 직접 이어 쓴다. 사용자가 가진 파일은 `file-pick`의 `pickFiles`로 고르고 `asset-library`의 `importFiles`로 저장한다. 파일을 직접 읽는 코드(디코더, Worker)는 `asset-library`의 `blobs`로 받는다.
- **언어 모델**은 `llm` 인터페이스 뒤에 둔다(`llm-openai`: OpenAI 호환 서버, 테스트용 `llm-memory`). 
- **플랫폼마다 다른 I/O**(저장소, 렌더링, 입력, 소리)는 인터페이스(`src/interfaces/`)를 구현하는 Component로 만든다. 그 인터페이스의 공통 적합성 테스트를 통과해야 한다.
- **렌더링 엔진(현재 three.js)**은 `renderer-three` Component만 알고 있어야 한다. 폼 안에 3D를 그릴 때는 `viewport-3d` 컨트롤을 두고, 호스트가 renderer-three의 `containerSelector`로 그 컨트롤을 가리킨다.
  - 엔진 교체 = 새 `renderer-*` Component를 만들고 적합성 테스트를 통과시킨 뒤, 호스트 엔트리 한 줄을 바꾸는 것이다.
  - 인터페이스가 표현하지 못하는 기능이 필요하면, 인터페이스와 모든 구현을 함께 확장한다.
- **프로젝트를 데이터로 실행**할 때는 `program-host`를 쓴다. 타입 이름으로 Component를 찾아 별도 Program에서 돌리고, 플랫폼 Thing(ui·renderer 등)은 다시 불러와도 유지한다. 에디터의 씬·게임 뷰와 내보낸 HTML이 같은 방식으로 실행된다.
  `catalog-web.ts`는 브라우저에서 쓸 수 있고 three.js를 포함하지 않는 Component 목록이며 `tools/generate-catalog.mjs`가 함께 만든다.
- **호스트 엔트리**(`web/main.ts`, `cli/main.ts`)는 플랫폼 Component를 고르고 Program을 만드는 일만 한다.
- **단일 HTML 빌드**: 단일 파일은 컴파일된 실행 코드를 말한다. 리소스(에셋)는 별도 파일로 두고 `asset-library`로 다룬다.
  - 실행 HTML은 `file://`에서도 동작해야 한다. 스크립트는 인라인으로 넣고, 외부 CDN과 `fetch`로 로컬 파일 읽기는 쓰지 않는다.
  - 리소스는 원격 URL을 그대로 쓰거나, 사용자가 원하면 `asset-library.download`로 받아 로컬 저장소에서 쓴다.
    https에서는 `storage-opfs`, `file://`에서는 `storage-indexeddb`를 쓴다(OPFS는 `file://`에서 동작하지 않는다).
  - https로 서비스하는 앱은 오프라인에서도 열려야 하므로 Service Worker가 필수다. `buildSingleHtml`에 `offline`을 주면
    HTML 옆에 `sw.js`와 `<이름>.webmanifest`를 함께 만들고, 앱은 `offline-shell` Component로 등록한다.
    캐시 이름에 Service Worker의 scope(폴더)가 들어가므로, 한 사이트의 여러 폴더에 앱을 함께 올려도 서로의 오프라인 캐시를 지우지 않는다.
  - 빌드는 공통 도구 `tools/single-html.mjs`를 쓴다.
- **앱은 필요한 Component만 직접 import한다.** `catalog.ts`는 검증과 테스트용이다.
- **예약 함수 이름과 겹치는 action을 만들지 않는다.** 예: 속성 변경 action은 `update`가 아니라 `setProps`로 짓는다.
- **UI 이벤트는 같은 DOM 이벤트 안에서도 리스너마다 따로 배달된다.** 브라우저는 리스너 하나가 끝날 때마다 microtask를 비우므로,
  요소 리스너가 연 것을 같은 이벤트의 페이지(`@root`) 리스너가 곧바로 닫을 수 있다. 바깥 클릭으로 닫기 같은 처리는 이를 고려한다(예: `menu`의 popup).
- **listener 주소는 그 action을 가진 Component에만 등록한다.** 이벤트 종류가 다르면 목록을 나눈다. 예: director의 `listeners`(onState)와 `outputs`(onCode 등).

## 작업 규칙

- 사용자가 생각날 때마다 지시하는 기능을 이어서 추가한다. 범용 기능은 이 저장소에, 특정 앱의 기능은 그 앱의 저장소에 넣는다.
- 컨텍스트에서 찾을 수 없는 코드나 정해지지 않은 사항은 **추측해서 진행하지 않고, 먼저 질문해서 확인한 뒤** 작업한다.
- 변경 후에는 `npm run typecheck`, `npm test`, `npm run catalog:validate`를 실행해 통과를 확인한다.

## 명령어

```bash
npm install
npm test                  # 프레임워크·컴포넌트 테스트 + 예제 빌드와 헤드리스 테스트
npm run typecheck         # 카탈로그 + 예제 타입 검사
npm run catalog:validate  # 모든 component.json을 클래스와 대조
npm run gallery:build     # examples/component-gallery/dist/component-gallery.html (오프라인 빌드 가능)
npm run gallery:smoke:web # 갤러리를 file://로 열어 모든 컨트롤의 실제 DOM 동작 스모크 테스트 (Playwright 필요)
node examples/component-gallery/dist/net-demo.mjs        # 갤러리의 Node 쪽: 실제 HTTP 데모 API(CORS), TCP·UDP 에코 서버
npm run scene:build       # examples/scene-gallery/dist/scene-gallery.html: Unity 벤치마크 씬 갤러리 (오프라인 빌드 가능)
npm run scene:smoke:web   # 씬 갤러리를 file://로 열어 WebGL·키보드·툴바 스모크 테스트 (Playwright 필요)
npm run io:smoke:web      # 큰 파일 저장·이어받기·내 파일 가져오기·포인터 잠금·소리 스트림을 실제 브라우저에서 확인 (Playwright 필요; -- firefox webkit)
npm run docs:generate     # docs/components.md, docs/components/, docs/interfaces.md, llms-full.txt 재생성 (npm test가 최신인지 검사)
npm run template:test     # npm pack한 패키지를 templates/app 복사본에 설치해 빌드·테스트 (앱 저장소에서 쓰는 방식 그대로)
node tools/component-manifest.mjs <컴포넌트 폴더…>  # index.ts(JSDoc)에서 component.json 생성
node tools/generate-catalog.mjs                    # components 폴더로부터 catalog.ts 재생성
```
