# OpenCraft (시제품)

말이나 캡처로 마인크래프트 건축물을 설계하고, 3D로 층별로 뜯어보고, 게임으로 가져가는 MCP 서버입니다. 자바판 1.21.4 블록 기준입니다.

## 쓰는 법

1. Claude Code에 연결: `claude mcp add --scope user opencraft -- node "<이 폴더>/src/server.js"`
2. 새 대화에서 만들고 싶은 건물을 말하거나 캡처를 붙여넣습니다.
3. Claude가 준 링크로 뷰어를 엽니다. 뷰어만 따로 열려면 `node src/web.js`

뷰어 단축키: `1` 전체, `2` 층별(위아래 화살표), `3` 분해, `4` 따라 짓기(좌우 화살표)

## 구성

- `src/build.js` 설계도를 블록으로 바꾸는 엔진과 자체 검사
- `src/mesh.js`, `src/textures.js` 블록 모양과 직접 그린 텍스처 (모장 파일을 쓰지 않음)
- `src/render.js` AI가 결과를 확인할 때 쓰는 그림 렌더러
- `src/export.js` 데이터팩, Litematica, WorldEdit 내보내기
- `src/server.js` MCP 도구, `src/guide.md` AI가 읽는 설계 지침
- `viewer/` 3D 뷰어, `builds/` 저장된 건축물 (버전별)

테스트: `npm test`

마인크래프트 공식 제품이 아닙니다. Mojang 또는 Microsoft의 승인을 받지 않았고 관련도 없습니다.
