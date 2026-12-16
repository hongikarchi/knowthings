# 알것 서버

이 PC에서만 열리는 알것 화면과 질문 기록을 제공합니다. Windows, Node.js 24 이상, Rust와 [검색에 필요한 파일](../core/README.md)이 필요합니다. 답을 쓰려면 이 PC의 Claude Code 또는 Codex에 로그인하세요.

## 처음 한 번

저장소 맨 위에서 PowerShell로 실행하세요.

```powershell
cargo build --manifest-path core/Cargo.toml --release -p search
npm.cmd --prefix web ci
npm.cmd --prefix web run build:reader
npm.cmd --prefix server ci
```

## 시작과 종료

`KNOWTHINGS_BUILD`에는 `kiwi`와 `model`이 들어 있는 폴더를 지정하세요. 아래는 저장소의 `data\build`에 둔 경우입니다.

```powershell
$env:KNOWTHINGS_BUILD = (Resolve-Path .\data\build).Path
npm.cmd --prefix server start
```

[알것 열기](http://127.0.0.1:47190). 처음에는 **자료 받기**를 눌러 이름과 [current.json](../contracts/current.schema.json)이 있는 자료 폴더의 전체 경로를 입력하세요. 이 폴더에는 질문 기록을 쓸 수 있어야 합니다. 종료할 때는 실행한 PowerShell에서 Ctrl+C를 누르세요.

설정과 받은 자료는 기본으로 `%LOCALAPPDATA%\knowthings\reader`에 둡니다. 다른 곳을 쓰려면 시작 전에 `KNOWTHINGS_HOME`에 전용 폴더의 전체 경로를 지정하세요. 이 PC에서 쓴 기록도 여기에 남습니다. 회사 서버에 연결되면 같은 자료 폴더에 빠진 기록만 더합니다.

두 경로는 이 PC의 `server/.env`에 한 줄씩 `변수명=전체경로` 형식으로 저장할 수 있습니다. 그러면 다음부터는 저장소 맨 위에서 `npm.cmd --prefix server start`만 실행하면 됩니다.

Claude Code가 답하지 못하면 Codex를 사용합니다. 대화를 이어 가기 위해 Codex는 문서 대목을 포함한 대화 내용을 이 PC의 자체 기록에 남깁니다.

## 한 프로젝트에서 Claude Code와 Codex 연결하기

알것을 켜 두세요. 연결할 프로젝트의 맨 위 폴더에 아래 설정을 넣으세요. 파일이 이미 있으면 기존 설정을 유지하고 `knowthings` 항목만 추가하세요.

[Claude Code](https://code.claude.com/docs/en/mcp)는 `.mcp.json`을 읽습니다. 처음 열 때 서버 주소를 확인하고 연결을 승인하세요.

```json
{
  "mcpServers": {
    "knowthings": { "type": "http", "url": "http://127.0.0.1:47190/mcp" }
  }
}
```

[Codex](https://developers.openai.com/codex/mcp/)는 신뢰하는 프로젝트에서만 `.codex/config.toml`을 읽습니다.

```toml
[mcp_servers.knowthings]
url = "http://127.0.0.1:47190/mcp"
```

그 프로젝트에서 새 대화를 열고 `/mcp`로 `knowthings`가 연결됐는지 확인하세요. 검색하고 인용문을 원문과 대조하는 순서는 [스킬 초안](../docs/skill/SKILL.md)에 있습니다.

## 검사

저장소 맨 위에서 `npm.cmd --prefix server run check`를 실행하세요. 예시 자료로 통신, 자료 교체와 질문 기록을 검사합니다. 실제 자료나 AI 로그인이 필요하지 않습니다.
