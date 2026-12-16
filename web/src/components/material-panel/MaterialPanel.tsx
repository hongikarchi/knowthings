import type { ReactNode } from 'react';
import type { ArchiveDocument, DocumentRef } from '../../lib/reader-types';
import { DetailPanel } from '../detail-panel/DetailPanel';
import { DocumentList } from '../document-list/DocumentList';
import { PassagePanel, type PassageTarget } from '../passage-panel/PassagePanel';
import { Spinner } from '../spinner/Spinner';

/** What a right column is about: a question with the documents of its answer. */
export interface Material {
  question: string;
  /** What the documents are: 출처, 찾은 문서. */
  kind: string;
  documents: (DocumentRef & { number?: number })[];
  /** The documents are still being looked for. */
  searching?: boolean;
}

export const materialLabel = ({ kind, documents, searching }: Material): string =>
  searching ? '문서를 찾는 중' : `${kind} ${documents.length}개`;

export interface MaterialPanelProps {
  material: Material;
  /** The document that is open in place of the list. */
  target: PassageTarget | null;
  onOpen: (doc_id: number) => void;
  onBack: () => void;
  onClose: () => void;
  load: (input: { doc_id: number }) => Promise<ArchiveDocument>;
  open: (input: { doc_id: number; what: 'file' | 'folder' }) => Promise<void>;
  /** The actions of an open document, after those that open the original. */
  actions?: (doc_id: number) => ReactNode;
}

/** The right column of a question: the list of its documents, or one of them with a way back to the list. */
export function MaterialPanel({
  material,
  target,
  onOpen,
  onBack,
  onClose,
  load,
  open,
  actions,
}: MaterialPanelProps) {
  const label = materialLabel(material);
  if (target)
    return (
      <PassagePanel
        target={target}
        back={{ label, onBack }}
        about={material.question}
        load={load}
        open={open}
        onClose={onClose}
        closeLabel="자료 접기"
        actions={actions?.(target.doc_id)}
      />
    );
  return (
    <DetailPanel aria-label={label} where={<b>{label}</b>} onClose={onClose} closeLabel="자료 접기">
      <p className="ui-quiet">질문: {material.question}</p>
      {material.searching && <Spinner label="true">문서를 찾는 중</Spinner>}
      {!material.searching && !material.documents.length && <p>보여 줄 문서가 없습니다.</p>}
      {material.documents.length > 0 && (
        <DocumentList documents={material.documents} onOpen={onOpen} />
      )}
    </DetailPanel>
  );
}
