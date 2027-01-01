# 알것 서버

이 PC에서만 열리는 알것 화면과 질문 기록을 제공합니다. Windows, Rust와 [검색에 필요한 파일](../core/README.md)이 필요하고, 화면을 빌드할 때 [Node.js](../web/README.md)를 씁니다. 답을 쓰려면 이 PC의 Claude Code 또는 Codex에 로그인하세요.

## 처음 한 번

저장소 맨 위에서 PowerShell로 실행하세요.

```powershell
cargo build --manifest-path core/Cargo.toml --release -p search
Push-Location server; cargo build --release --bin server; Pop-Location
npm.cmd --prefix web ci
npm.cmd --prefix web run build:reader
```

## 시작과 종료

`KNOWTHINGS_BUILD`에는 `kiwi`와 `model`이 들어 있는 폴더를 지정하세요. 아래는 저장소의 `data\build`에 둔 경우입니다.

```powershell
$env:KNOWTHINGS_BUILD = (Resolve-Path .\data\build).Path
.\server\target\release\server.exe
```

[알것 열기](http://127.0.0.1:47190). 처음에는 이름과 [parts-1.json](../contracts/parts.schema.json)이 있는 자료 폴더의 전체 경로를 입력하고 **시작하기**를 누르세요. 이 폴더에는 질문 기록을 쓸 수 있어야 합니다. 종료할 때는 실행한 PowerShell에서 Ctrl+C를 누르세요.

의미 모델은 자료 폴더에 없습니다. `parts-1.json`에 적힌 이름의 파일을 받을 수 있는 웹 주소를 시작 전에 `KNOWTHINGS_MODEL_ADDRESS`에 지정하세요(파일 이름은 빼고 적습니다). 모델이 없으면 질문의 낱말로만 찾습니다.

설정과 받은 자료는 기본으로 `%LOCALAPPDATA%\knowthings\reader`에 둡니다. 다른 곳을 쓰려면 시작 전에 `KNOWTHINGS_HOME`에 전용 폴더의 전체 경로를 지정하세요. 이 PC에서 쓴 기록도 여기에 남습니다. 회사 서버에 연결되면 같은 자료 폴더에 빠진 기록만 더합니다.

이 값들은 이 PC의 `server/.env`에 한 줄씩 `변수명=값` 형식으로 저장할 수 있습니다. 그러면 다음부터는 저장소 맨 위에서 `.\server\target\release\server.exe`만 실행하면 됩니다.

Claude Code가 답하지 못하면 Codex를 사용합니다. 대화를 이어 가기 위해 Codex는 문서 대목을 포함한 대화 내용을 이 PC의 자체 기록에 남깁니다.

## 관리 프로그램

저장소 맨 위에서 [문서와 도면 읽기](../extract/README.md) 안내대로 두 프로그램을 준비하세요. [관리용 검색 프로그램](../core/README.md#keeper-child)은 빌드 명령만 실행하세요. 서버가 프로그램을 시작합니다. 웹 패키지는 [처음 한 번](#처음-한-번)의 `ci` 명령으로 설치하세요.

같은 PowerShell에서 다음 경로를 지정하세요.

| 항목 | 지정할 경로 |
|---|---|
| `KNOWTHINGS_BUILD` | [모델과 작업 자료](../core/README.md#what-it-needs)를 둘 쓰기 가능한 로컬 폴더입니다. 자료실마다 따로 둡니다. |
| `EXTRACT_DWG` | 도면 읽기 프로그램의 전체 경로입니다. 아래에서 복사한 뒤 지정합니다. |
| `KNOWTHINGS_HOME` | 관리 설정과 마지막 결과를 따로 둘 때만 지정합니다. 기본값은 `%LOCALAPPDATA%\knowthings\keeper`입니다. 직원용 프로그램과 같은 폴더를 쓰지 마세요. |

서버와 화면, 도면 읽기 프로그램을 빌드하고, 실행에 필요한 파일을 원래 저장소의 `data\keeper\program`에 복사하세요. 업데이트는 며칠씩 걸릴 수 있으므로 작업용 폴더(worktree)에서 바로 실행하지 마세요. 도중에 그 폴더가 정리되면 문서를 읽을 수 없습니다. 새 버전으로 바꿀 때는 관리 프로그램을 끄고 같은 명령을 다시 실행하세요.

```powershell
Push-Location server; cargo build --release --bin keeper; Pop-Location
npm.cmd --prefix web run build:keeper
dotnet build extract-dwg/src/ExtractDwg -c Release
$program = '<원래 저장소의 전체 경로>\data\keeper\program'
foreach ($part in 'contracts', 'extract', 'web\dist\keeper', 'extract-dwg\src\ExtractDwg\bin\Release\net8.0') { robocopy $part "$program\$part" /MIR /NFL /NDL }
robocopy core\target-gpu\release "$program\core\target-gpu\release" ingest.exe search.exe *.dll
robocopy server\target\release $program keeper.exe
```

복사한 폴더에서 시작하세요. 다음부터는 `KNOWTHINGS_BUILD`, `KNOWTHINGS_HOME`, `$program`을 지정한 뒤 아래 명령만 실행하면 됩니다. 가운데 세 줄은 다른 작업이 느려지지 않도록 코어 20개 중 10개만 쓰고 우선순위를 낮춥니다. 관리 프로그램과 읽기 프로그램이 모두 이 설정을 물려받습니다.

```powershell
$env:EXTRACT_DWG = "$program\extract-dwg\src\ExtractDwg\bin\Release\net8.0\ExtractDwg.exe"
$shell = Get-Process -Id $PID
$shell.PriorityClass = 'BelowNormal'
$shell.ProcessorAffinity = 0x3FF
Set-Location $program
.\keeper.exe
```

다른 PowerShell에서 아래 명령을 실행해 `BelowNormal`과 `1023`이 나오면 설정이 적용된 것입니다.

```powershell
Get-Process keeper, ingest | Select-Object ProcessName, Id, PriorityClass, ProcessorAffinity
```

[알것 관리 열기](http://127.0.0.1:47191). **설정**에서 읽을 폴더를 한 줄에 하나씩 적고, 직원들이 자료를 받아 갈 **알것 자료 폴더**를 지정하세요. 경로는 모두 전체 경로로 적으세요. 작업 폴더와 게시할 폴더는 읽을 폴더 밖에 따로 둡니다. 엑셀 파일은 지금은 경로만 저장합니다.

**업데이트**에서 바뀔 파일을 확인한 뒤 시작하세요. 끝나면 자료 폴더에 [parts-1.json](../contracts/parts.schema.json)과 새 자료가 생깁니다. 처음 한 번은 자료 전체를 만들어 회사 서버에 올리느라 30분쯤 더 걸리고, 다음부터는 바뀐 것만 더합니다. 창을 닫아도 계속됩니다. 종료할 때는 PowerShell에서 Ctrl+C를 누르세요. 작업 도중 종료했다면 다음에 **멈춘 업데이트 확인**과 **이어서 업데이트**를 눌러 남은 파일을 확인한 뒤 시작하세요.

자료 현황과 나쁜 답의 후보는 게시한 자료에서 보여 줍니다. 관리 프로그램도 직원 PC처럼 그 자료를 `KNOWTHINGS_HOME` 아래 `parts`에 받아 두므로 약 3GB가 필요합니다.

**나쁜 답**에서는 문서를 골라 답이 있다고 표시하거나 자료에 답이 없다고 표시합니다. 처리 기록은 질문 기록에 ‘관리자’ 이름으로 남습니다.

관리용 도구 주소는 `http://127.0.0.1:47191/mcp`입니다. [관리용 도구 목록](../docs/SPEC.md#api-and-mcp-tools) 중 `update_database`는 미리보기(`dry_run: true`)를 지정하지 않으면 실제로 게시하고, `update_bad_answer`는 처리 결과를 기록합니다.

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

그 프로젝트에서 새 대화를 열고 `/mcp`로 `knowthings`가 연결됐는지 확인하세요. 검색하고 인용문을 원문과 대조하는 순서는 [AccountSwitch의 알것 스킬](https://github.com/hongikarchi/AccountSwitch/blob/main/setup-content/claude/skills/knowthings/SKILL.md)에 있습니다.

## 검사

저장소 맨 위에서 `cargo test --manifest-path server/Cargo.toml`을 실행하세요. 예시 자료로 통신, 자료 교체와 질문 기록을 검사합니다. 실제 자료나 AI 로그인이 필요하지 않습니다.
