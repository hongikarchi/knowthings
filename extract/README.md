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

글자 인식 모델은 처음 쓸 때 내려받습니다. 이미 설치된 모델만 쓰려면
`$env:KORDOC_OFFLINE = '1'`을 설정합니다. 그래픽 카드를 먼저 시도하고 사용할 수 없으면 중앙 처리 장치로 읽습니다.
[이미지 선택 기준](src/document.ts)과 [각 프로그램의 검사 명령](../structure.json)을 참고하세요.
