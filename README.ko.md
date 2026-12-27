<div align="center">

<img src="docs/images/banner.png" width="100%" alt="떠 있는 섬 위에 블록으로 쓴 OpenCraft">

### 사진과 말을 넣으면, 마인크래프트 건축물이 나옵니다

**말, 설계도, 캡처 한 장을 마인크래프트 건축물로 바꿉니다. 뜯어보고, 미리 지어보고, 블록 하나씩 따라 지을 수 있습니다.**

![Minecraft Java 1.21.4](https://img.shields.io/badge/Minecraft%20Java-1.21.4-5b8c3e)
![Node 22.13+](https://img.shields.io/badge/Node-22.13%2B-339933)
![MCP server](https://img.shields.io/badge/MCP-server-6b4a31)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[시작하기](#시작하기) · [할 수 있는 일](#할-수-있는-일) · [사진을 읽는 방법](#사진을-읽는-방법) · [연결할 수 있는 AI](#연결할-수-있는-ai) · [정확도](#정확도와-한계)

[English](README.md) · 한국어

<img src="docs/images/build.gif" width="640" alt="여관이 한 단계씩 지어진 뒤 한 바퀴 도는 모습">

</div>

OpenCraft는 내 컴퓨터에서 도는 웹 앱이자 [MCP](https://modelcontextprotocol.io) 서버입니다. 설계는 이미 쓰고 있는 AI가 맡고, OpenCraft는 사진을 재고, 결과를 그려 보여주고, 재료를 세고, 게임에 넣을 파일을 만듭니다.

> [!NOTE]
> 초기 버전입니다. [아직 확인하지 못한 것](#정확도와-한계)을 먼저 봐주세요.

## 사진 한 장으로 건물 전체를

| AI에게 준 사진 | 지은 결과, 같은 각도 | 같은 건물을 다른 쪽에서 |
| :---: | :---: | :---: |
| <img src="docs/images/farmhouse-photo.png" alt="빨간 지붕 농가 사진"> | <img src="docs/images/farmhouse-build.png" alt="같은 각도에서 본 농가 결과"> | <img src="docs/images/farmhouse-other.png" alt="사진에 안 보이던 왼쪽에서 본 농가 결과"> |
| <img src="docs/images/modern-photo.png" alt="현대식 2층 집 사진"> | <img src="docs/images/modern-build.png" alt="같은 각도에서 본 현대식 집 결과"> | <img src="docs/images/modern-other.png" alt="다른 쪽에서 본 현대식 집 결과"> |

왼쪽 사진 한 장으로 지었고, Grok은 벽 위치만 짚었습니다. 사진은 OpenCraft가 직접 그린 시험 장면입니다. 정답을 알고 있어서 결과를 채점할 수 있습니다.

## 할 수 있는 일

- **사진으로 짓기.** 캡처를 붙여넣으면 같은 건물을 3D로 만들고, 사진 위에 겹쳐 확인할 수 있습니다.
- **말로 짓기.** 원하는 건물을 적고 대화로 계속 고칩니다. 모든 버전이 남습니다.
- **뜯어보기.** 한 층씩 보거나, 층을 벌려 보거나, 단계마다 필요한 재료를 보며 따라 지을 수 있습니다.
- **서바이벌과 크리에이티브.** 서바이벌에서는 가진 자원으로 어디까지 짓는지, 무엇을 어떤 순서로 만들고 더 모아야 하는지 계산합니다. 모자란 블록은 가진 블록으로 바꿔줍니다.
- **인벤토리.** 게임과 같은 모양으로 보여줍니다. 글로 적거나, 캡처에서 읽거나, 자바판 월드와 연결해 맞춰 둘 수 있습니다.
- **게임에 넣기.** Litematica, WorldEdit, 데이터팩으로 내보내거나 월드에 바로 설치합니다.

| 서바이벌: 모자란 블록은 흐리게 | 층을 벌려 보기 |
| :---: | :---: |
| <img src="docs/images/survival.jpg" alt="인벤토리와 모자란 재료가 보이는 서바이벌 화면"> | <img src="docs/images/layers.jpg" alt="층을 벌려 놓은 여관"> |

## 시작하기

[Node.js](https://nodejs.org) 22.13 이상이 필요합니다.

```bash
git clone https://github.com/junjunjunbong/opencraft.git
cd opencraft
npm install
npm start
```

브라우저에 http://localhost:4180 이 열리고 예시 건물 두 채가 보입니다. 화면은 영어가 기본이고, 오른쪽 위 **한국어**를 누르면 한국어로 바뀝니다. **AI 연결하기**에서 쓸 AI를 고른 뒤, 짓고 싶은 것을 적거나 캡처를 붙여넣습니다.

### Claude Code, Codex에서 바로 쓰기

OpenCraft는 MCP 서버이기도 합니다. 한 번만 연결하면 말로 시킬 수 있습니다.

<div align="center">
<img src="docs/images/mcp.gif" width="820" alt="터미널에서 OpenCraft를 Claude Code에 연결하고 돌 망루를 부탁하자 화면에 망루가 올라가는 모습">

<sub>실제 Claude Code 실행을 짧게 줄인 것입니다. 망루가 완성되기까지 44초 걸렸습니다.</sub>
</div>

**1. 연결하기.** `opencraft` 폴더 안에서 쓰는 도구에 맞는 줄을 한 번만 실행합니다.

```bash
claude mcp add --scope user opencraft -- node "$PWD/src/server.js"
```

```bash
codex mcp add opencraft -- node "$PWD/src/server.js"
```

Grok Build와 다른 MCP 앱에 넣을 내용은 `node bin/opencraft.js connect`가 알려줍니다.

**2. 시키기.** 아무 폴더에서나 `claude`나 `codex`를 켜고 원하는 것을 말합니다.

> OpenCraft로 작은 돌 망루를 지어줘

**3. 보기.** AI가 준 링크를 열면 건물이 나타납니다. "지붕을 더 가파르게 해줘", "더 모아야 할 재료가 뭐야?"처럼 이어서 말하면 화면도 따라 바뀝니다.

사진 속 건물을 지으려면 파일 위치를 알려주세요. 예: "~/Pictures/house.png 속 집을 OpenCraft로 지어줘"

## 연결할 수 있는 AI

| 방식 | 종류 |
| --- | --- |
| 설치한 도구 | Grok Build (추천), Claude Code, Codex |
| API 키 | xAI, Claude, OpenAI, Gemini, OpenRouter |
| 내 컴퓨터 | Ollama, LM Studio, OpenAI 호환 서버 |

설치한 도구는 직접 로그인한 상태 그대로 실행합니다. OpenCraft는 그 로그인 정보를 보거나 저장하지 않습니다. API 키는 이 컴퓨터의 `~/.opencraft`에만 저장됩니다. 사진과 글은 고른 AI에게만 전달됩니다.

## 사진을 읽는 방법

마인크래프트의 모든 모서리는 세 방향으로만 뻗어 있습니다. OpenCraft는 이 점을 이용해 AI의 눈대중 대신 픽셀로 잽니다.

1. **카메라.** 직선들이 모이는 방향으로 카메라 각도와 시야각을 구합니다.
2. **크기.** 벽에 반복되는 블록 경계로 가로세로가 몇 칸인지 구합니다.
3. **모양.** 벽을 정면으로 펴서 칸마다 어떤 블록인지 읽습니다. 정확히 짚기는 어려우므로 모서리를 조금씩 바꿔 여덟 번 동시에 읽고 가장 잘 맞는 것을 고릅니다. 깊이와 지붕은 후보를 세워 보고 사진과 가장 잘 맞는 것을 고릅니다.
4. **세부.** 굴뚝, 문, 작은 창문, 난간은 하나씩 붙여 보고 사진과 더 비슷해질 때만 남깁니다. 땅에는 길, 테라스, 수영장까지 옮깁니다.
5. **AI**는 처음에 벽 위치만 짚고, 마지막에 남은 곳만 고칩니다. AI가 벽을 짚고 나면 10~20초 안에 첫 판이 나옵니다.

## 정확도와 한계

AI가 고치기 전의 첫 판을 정답과 비교한 값입니다.

| 사진 | 제자리에 놓인 블록 | 문 |
| --- | ---: | --- |
| 농가와 현대식 집, 짚는 위치를 18가지로 바꿔 가며 | 97~100% | 18번 모두 맞음 |
| 같은 두 집에 노을, 어스름, 강한 빛, 안개, 심한 압축, 단축바와 손을 넣은 사진 | 88~100% | 14장 중 10장 맞음, 안개에서는 나무 종류가 틀림 |
| 큰 사진에서 잘라낸 화면 | 90, 98% | 맞음 |
| 시야각을 90으로 넓힌 화면 | 97, 60% | 맞음 |
| 양옆에 붙은 건물이 있는 집, 탑이 달린 집 | 92, 100% | 맞음 |
| ㄱ자 집 | 82% | 맞음 |
| 둥근 탑이 있는 여관, 탑이 네 개인 성 | 23, 23% | 틀림, 성에는 문이 없음 |
| 나무에 거의 가린 집 | 24, 19% | 못 찾음 |

"제자리에 놓인 블록"은 안 보이는 면까지 포함해 겉면의 블록이 얼마나 겹치는지를 잰 값이고, 재질은 따지지 않습니다. 제자리에 놓인 블록 중 재질까지 맞은 비율은 맑은 낮의 현대식 집이 100%, 농가가 약 4분의 3입니다. 농가는 조약돌을 석재 벽돌로 읽습니다. 이 사진들은 다듬는 데 썼으므로 다른 사진은 이보다 낮을 수 있습니다. 쓰지 않은 무작위 집 16채에서는 본채 15채가 정확하고 1채는 깊이가 두 칸 달랐습니다. 또 다른 24채에서는 23채의 문이 맞았고, 사진에 보이는 창문 블록의 76%를 찾았습니다.

기다리는 시간은 대부분 AI가 생각하는 시간입니다. Grok으로 네 번 지어 보니 사진을 넣고 답이 끝날 때까지 1분 반에서 6분이 걸렸습니다.

아직 확인하지 못한 것:

- **실제 게임 캡처.** 위 사진은 모두 OpenCraft가 그린 것입니다. 셰이더와 리소스팩에 따라 점수가 내려갈 수 있습니다.
- **옆에 붙은 작은 건물.** 앞의 16채에서 9개 중 3개가 정확했습니다. 틀린 것 중 4개는 사진에 거의 안 보였고, 나머지는 한두 칸 달랐습니다. 초안이 사진과 맞지 않으면 AI에게 다시 짚으라고 알립니다.
- **안개 속 블록 이름.** 모양은 맞지만 흐린 색을 다른 블록으로 읽기 쉽습니다.
- **안 보이는 면**은 추측입니다. 사진 한 장으로는 알 수 없습니다.
- **게임에서 열어보기.** 내보낸 파일은 테스트로만 확인했고, 실제 게임에서는 아직 열어보지 않았습니다.
- **API 키 연결**은 실제 계정이 아니라 시험용 서버로만 확인했습니다.

## 개발

```bash
npm test
```

코드 구성은 [영어 README](README.md#development)에, 고친 내용을 보내는 방법은 [CONTRIBUTING.md](CONTRIBUTING.md)에 있습니다.

## 출처

블록 데이터는 [minecraft-data](https://github.com/PrismarineJS/minecraft-data), 제작법은 [mcmeta](https://github.com/misode/mcmeta), 3D 화면은 [three.js](https://threejs.org)를 씁니다. 블록 무늬는 코드로 그린 것이며 게임의 텍스처는 들어 있지 않습니다.

## 라이선스

[MIT](LICENSE)입니다. 누구나 자유롭게 쓰고, 고치고, 나눌 수 있습니다. 마인크래프트 자체와 그 이름, 데이터의 권리는 Mojang과 Microsoft에 있습니다.

---

마인크래프트 공식 제품이 아닙니다. Mojang 또는 Microsoft의 승인을 받지 않았고 관련도 없습니다.
