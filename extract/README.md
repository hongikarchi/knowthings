# 문서와 도면 읽기

Windows에서 Node.js와 .NET 8을 씁니다. Node.js 버전은 [package.json](package.json)의 `engines`를 따릅니다.
저장소 맨 위에서 PowerShell로 준비합니다.

```powershell
npm ci --prefix extract
dotnet build extract-dwg
$env:EXTRACT_DWG = (Resolve-Path extract-dwg/src/ExtractDwg/bin/Debug/net8.0/ExtractDwg.exe).Path
```

관리 프로그램은 도면에는 `& $env:EXTRACT_DWG`, 나머지 파일에는 `node extract/src/main.ts`를 실행합니다.
메일에 딸린 도면도 읽으려면 문서 추출기를 시작할 때 위 환경 변수를 전달하거나
`ExtractDwg.exe`를 실행 경로에 둡니다. [입출력 규약](../contracts/extract.schema.json)에 맞춰
한 줄에 파일 하나씩 보내고, 작업이 끝나면 입력을 닫습니다.

같은 파일에서 다른 글이 나올 수 있게 프로그램, 라이브러리나 설정을 바꾸면
[reuse.rs](../core/ingest/src/reuse.rs)의 `READER`를 1 올립니다. 그래야 이전 버전으로 읽은 글을 복사본에 다시 쓰지 않습니다.

글자 인식 모델은 처음 쓸 때 내려받습니다. 이미 설치된 모델만 쓰려면
`$env:KORDOC_OFFLINE = '1'`을 설정합니다. 그래픽 카드를 먼저 시도하고 사용할 수 없으면 중앙 처리 장치로 읽습니다.
[이미지 선택 기준](src/document.ts)과 [각 프로그램의 검사 명령](../structure.json)을 참고하세요.

## 처리 한도

두 프로그램과 관리 프로그램은 [공통 설정](../contracts/extract-limits.json)을 읽습니다. 한도를 바꾸면 도면 프로그램과 관리 프로그램을 다시 빌드합니다.

| 항목 | 한도 | 적용 방식 |
|---|---:|---|
| 진행이 없는 시간 | 120초 | PDF 한 쪽, 메일 첨부 하나, 도면 개체 등에서 진척이 있으면 시간을 다시 잽니다. |
| 그림 파일의 진행이 없는 시간 | 600초 | 그림은 글자 인식이 끝날 때까지 진행 신호가 없습니다. tif는 한 쪽마다 시간을 다시 잽니다. 메일에 딸린 그림은 위의 120초를 따릅니다. |
| 파일 전체 시간 | 2시간 | 진행 신호가 계속 와도 이 시간이 지나면 멈춥니다. 메일은 첨부파일을 포함합니다. |
| PDF | 768MiB | 한 쪽씩 분리합니다. 분리할 수 없으면 원본에서 쪽 번호를 지정해 읽습니다. |
| 그 밖의 파일 | 256MiB | 도면과 메일 원본을 포함합니다. |
| 도면 하나를 읽는 메모리 | 1GiB에 파일 크기의 128배를 더한 값, 최대 16GiB | 넘으면 그 도면만 `error`로 기록하고 다음 도면을 읽습니다. |
| 함께 읽는 도면의 메모리 합계 | 20GiB | 관리 프로그램이 도면별 한도를 더합니다. 합계를 넘기는 도면은 자리가 날 때까지 기다리며, 이 시간은 파일 전체 시간에 넣지 않습니다. 메일에 딸린 도면은 합계에 넣지 않습니다. |

용량을 넘으면 `too_large`로 기록합니다. 시간 제한에 걸리면 완료한 PDF·tif 쪽과 메일 본문·첨부파일을
`partial` 표시와 함께 돌려줍니다. 보관한 글이 없으면 `error`를 돌려줍니다.
