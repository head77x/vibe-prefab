# CLAUDE.md

이 저장소는 [Vibe Prefab](https://github.com/head77x/vibe-prefab)(`vibe-prefab` 패키지)으로 만드는 앱을 담는다.
Component·Thing·Program 코드 규약의 원문은 `node_modules/vibe-prefab/ARCHITECTURE.md`이고, 이 문서와 다르면 그쪽을 따른다. 처음 작업할 때 읽는다.

## 먼저 읽을 것 (AI용)

Vibe Prefab의 목적은 AI가 같은 코드를 다시 쓰지 않고 검증된 Component를 골라 조합해 앱을 만들게 하는 것이다. 새 코드는 이 앱에만 있는 부분에만 쓴다.

1. `node_modules/vibe-prefab/llms.txt`: 무엇을 어떤 순서로 읽는지
2. `node_modules/vibe-prefab/docs/ai-guide.md`: 모델, 조립 순서, 완성된 작은 예제, 규칙, 흔한 실수
3. `node_modules/vibe-prefab/docs/components.md`: 모든 Component 한 줄 요약과 둘 위치(Thing·key), 태그별·인터페이스별 목록
4. 고른 Component만 `node_modules/vibe-prefab/docs/components/<name>.md`에서 properties·actions·회신을 확인한다.
   문서에 없는 Component·property·action 이름을 지어내지 않는다.
5. `vibe-prefab` 태그를 올릴 때는 `node_modules/vibe-prefab/docs/migration.md`: 버전마다 깨지는 것과 대신 쓸 것, 업그레이드 순서

## vibe-prefab 업그레이드

1. `package.json`에서 지금 태그를 확인하고, 새 버전의 `docs/migration.md`에서 지금 태그부터 목표 태그까지의 절을 오래된 것부터 모두 읽는다.
2. 태그를 올리고 `npm install`, `npm run typecheck`. 타입 오류는 migration.md의 "대신 쓸 것"으로 고친다.
3. Thing 구성(`apps/<app>/things.ts`)을 바꾸고, 앱이 저장해 둔 데이터의 모양이 바뀌었으면 불러올 때 한 번 변환한다.
4. 새 버전으로 필요 없어진 우회 코드를 걷어낸다.
5. `npm test`와 브라우저 스모크 테스트를 통과시키고, 이 앱의 문서(CLAUDE.md, README)도 새 API에 맞춘다.

프레임워크를 이 앱에 맞추지 않는다. 앱을 새 프레임워크에 맞춘다. 새 프레임워크로 안 되는 것이 있으면 vibe-prefab을 고친다(아래 프레임워크 우선 원칙).

## 저장소와 라이선스

- 이 저장소의 앱 코드는 저장소 소유자의 것이다(`LICENSE`). 비공개로 두고 상용으로 쓸 수 있다.
- `vibe-prefab`은 Apache License 2.0이다. 앱을 배포할 때는 Vibe Prefab의 저작권·라이선스 고지(`node_modules/vibe-prefab/NOTICE`, `LICENSE`)가 함께 가야 한다.
  - `vibe-prefab/tools/single-html.mjs`로 만든 단일 HTML은 고지를 번들 끝에 자동으로 넣는다.
  - esbuild로 직접 브라우저 번들을 만들 때는 `legalComments: "eof"`를 쓴다(`"none"`은 고지를 지운다).
- `vibe-prefab`의 파일을 이 저장소로 복사해서 고치지 않는다. 범용 Component가 새로 필요하거나 고쳐야 하면
  vibe-prefab 저장소에 먼저 반영하고(새 태그), 이 저장소 `package.json`의 `vibe-prefab` 태그를 올린다.

## 개발 방식: 탑다운 (Top-down)

모듈을 먼저 설계해 놓고 조합하는 상향식(bottom-up)이 아니라,
**최종 애플리케이션에서 출발해 필요한 만큼만 모듈로 쪼개 나가는** 방식으로 개발한다.

1. **최종 앱을 먼저 정한다.** 만들 애플리케이션 하나를 구체적인 예로 정한다.
2. **분해 계획을 세운다.** 앱을 Thing과 Component로 나누고, 어디까지 쪼갤지 정한다.
   먼저 vibe-prefab 카탈로그(`node_modules/vibe-prefab/languages/typescript/src/components/`)에 쓸 수 있는 Component가 있는지 찾는다.
   재사용 가치가 있고 properties·actions가 명확해지는 지점에서 멈춘다. 분해 계획은 구현 전에 사용자와 합의한다.
3. **Component로 구현한다.** 앱 전용 Component는 `apps/<app>/components/<name>/`에 둔다.
   `component.json` + `index.ts`로 만들고, `component.json`은 손으로 쓰지 않고 `npm run manifest -- apps/<app>/components/<name>`로 index.ts에서 생성한다.
   다른 앱에서도 쓸 만한 범용 Component는 vibe-prefab 저장소에 넣는다(위 라이선스 항목 참고).
4. **Thing과 Program으로 조립해 최종 앱을 검증한다.** 조립은 `apps/<app>/things.ts`에 데이터로 적는다.
   앱 테스트(`apps/<app>/test/app.test.ts`)는 앱 Component가 manifest와 맞는지(`checkComponent`)와 앱의 동작을 헤드리스로 확인한다.
5. **반복한다.** 다음 앱에서는 기존 Component를 최대한 재사용하고, 부족한 것만 추가한다.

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

앱을 만들다 프레임워크의 버그나 부족한 점을 만나면, **이 저장소에서 우회하지 않고 vibe-prefab을 고친다.** 앱은 언제나 프레임워크를 의도대로 쓴다.

1. **앱에서 우회 코드를 만들지 않는다.** 동작하지 않는 기능 대신 다른 컨트롤을 쓰거나(예: 고장 난 체크박스 대신 버튼), 프레임워크가 해야 할 일을 앱 Component가 대신하거나(예: dataset이 못 하는 집계를 앱이 직접 계산), 프레임워크 코드를 복사해 고쳐 쓰지 않는다.
2. **vibe-prefab에서 고친다.** 버그는 원인 Component를 고치고 그 버그를 잡는 테스트를 함께 넣는다. 브라우저에서만 드러나는 문제는 브라우저 스모크 테스트로 잡는다. 부족한 기능은 기존 Component를 리팩토링해 받아들인다(모듈 재사용 규칙).
3. **새 태그를 만들고 앱이 그 태그를 쓴다.** 앱 저장소의 `vibe-prefab` 태그를 올리고, 앱은 고쳐진 기능을 정상적으로 쓴다.
4. **급하게 앱을 먼저 내야 해서 임시로 피해 가야 한다면** 사용자와 먼저 합의하고, 그 자리에 프레임워크 쪽 수정(PR)을 적어 두고, 태그가 나오면 바로 걷어낸다.

## 구조 메모

- **범용 Component**는 특정 앱의 개념을 모른다. 앱 이름이나 게임 고유 개념(notes, gunner 등)이 들어가면 앱 전용 Component다.
- **Node 전용 Component**(`platform: node`, 예: tcp-server)는 브라우저 앱에 넣지 않는다. 앱이 그런 Component를 쓸 때는 Node 쪽 Things를 별도 파일(예: vibe-prefab 갤러리 예제의 `node-things.ts`)로 나눠 브라우저 번들에 섞이지 않게 한다.
- **호스트 엔트리**(`web/main.ts`, `cli/main.ts`)는 플랫폼 Component를 고르고 Program을 만드는 일만 한다.
- **단일 HTML 빌드**: 단일 파일은 컴파일된 실행 코드를 말한다. 리소스(에셋)는 별도 파일로 두고 `asset-library`로 다룬다.
  - 실행 HTML은 `file://`에서도 동작해야 한다. 스크립트는 인라인으로 넣고, 외부 CDN과 `fetch`로 로컬 파일 읽기는 쓰지 않는다.
  - 리소스는 원격 URL을 그대로 쓰거나, 사용자가 원하면 `asset-library.download`로 받아 로컬 저장소에서 쓴다.
    https에서는 `storage-opfs`, `file://`에서는 `storage-indexeddb`를 쓴다(OPFS는 `file://`에서 동작하지 않는다).
  - https로 서비스하는 앱은 오프라인에서도 열려야 하므로 Service Worker가 필수다. `buildSingleHtml`에 `offline`을 주면
    HTML 옆에 `sw.js`와 `<이름>.webmanifest`를 함께 만들고, 앱은 `offline-shell` Component로 등록한다.
    캐시 이름에 Service Worker의 scope(폴더)가 들어가므로, 한 사이트의 여러 폴더에 앱을 함께 올려도 서로의 오프라인 캐시를 지우지 않는다.
  - 빌드는 vibe-prefab의 공통 도구 `vibe-prefab/tools/single-html.mjs`를 쓴다. 이 도구는 Vibe Prefab의 라이선스 고지를 번들 끝에 넣는다.
- **앱은 필요한 Component만 직접 import한다.** `catalog.ts`는 검증과 테스트용이다.
- **예약 함수 이름과 겹치는 action을 만들지 않는다.** 예: 속성 변경 action은 `update`가 아니라 `setProps`로 짓는다.
- **UI 이벤트는 같은 DOM 이벤트 안에서도 리스너마다 따로 배달된다.** 브라우저는 리스너 하나가 끝날 때마다 microtask를 비우므로,
  요소 리스너가 연 것을 같은 이벤트의 페이지(`@root`) 리스너가 곧바로 닫을 수 있다. 바깥 클릭으로 닫기 같은 처리는 이를 고려한다(예: `menu`의 popup).
- **listener 주소는 그 action을 가진 Component에만 등록한다.** 이벤트 종류가 다르면 목록을 나눈다. 예: director의 `listeners`(onState)와 `outputs`(onCode 등).

## 작업 규칙

- 사용자가 생각날 때마다 지시하는 기능을 이 저장소에 계속 이어서 추가한다.
- 컨텍스트에서 찾을 수 없는 코드나 정해지지 않은 사항은 **추측해서 진행하지 않고, 먼저 질문해서 확인한 뒤** 작업한다.
- 변경 후에는 `npm run typecheck`, `npm test`를 실행해 통과를 확인한다.

## 명령어

```bash
npm install                # vibe-prefab(git 태그)과 빌드 도구 설치
npm test                   # 모든 앱 빌드와 헤드리스 테스트
npm run typecheck          # 모든 앱 타입 검사
npm run manifest -- <컴포넌트 폴더…>  # index.ts(JSDoc)에서 component.json 생성
npm run hello:build        # apps/hello/dist/hello.html (오프라인 빌드 가능)
```
