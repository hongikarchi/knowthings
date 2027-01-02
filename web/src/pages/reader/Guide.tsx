import { Button } from '../../components/button/Button';
import { Modal } from '../../components/modal/Modal';

/** How to use the reader, in a few sentences over any screen. */
export function Guide({
  open,
  tray,
  onClose,
}: {
  open: boolean;
  /** The reader runs in the Windows window, which goes on in the notification area when it is closed. */
  tray: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      header="알것 사용 안내"
      footer={
        <Button variant="primary" onClick={onClose}>
          확인
        </Button>
      }
    >
      <div>
        <b>동료에게 묻듯이 물어보세요</b>
        <p>낱말만 적지 말고 문장으로 물어보세요. 사무소의 지난 문서에서 답을 찾아 드립니다.</p>
      </div>
      <div>
        <b>중요한 일에 쓰기 전에 원본을 확인하세요</b>
        <p>
          문장 뒤의 번호를 누르면 근거가 된 문서가 열립니다. 거기서 ‘원본 파일 열기’를 누르세요.
        </p>
      </div>
      <div>
        <b>답을 평가해 주세요</b>
        <p>답 아래에 있는 ‘좋은 답’이나 ‘나쁜 답’을 눌러 주세요.</p>
      </div>
      <div>
        <b>질문과 답은 모두가 볼 수 있습니다</b>
        <p>물어본 사람의 이름과 함께 ‘질문 기록’에 남고, 사무소 사람 모두가 볼 수 있습니다.</p>
      </div>
      <div>
        <b>AI 로그인과 사무실 네트워크가 필요합니다</b>
        <p>
          이 PC의 Claude Code나 Codex에 로그인되어 있어야 합니다. 자료를 다 받을 때까지, 그리고
          원본을 열 때는 사무실 네트워크에 연결해 주세요.
        </p>
      </div>
      {tray && (
        <div>
          <b>창을 닫아도 꺼지지 않습니다</b>
          <p>
            알림 영역에서 계속 실행됩니다. 끝내려면 그곳의 알것 아이콘을 마우스 오른쪽 버튼으로
            누르고 ‘종료’를 고르세요.
          </p>
        </div>
      )}
    </Modal>
  );
}
