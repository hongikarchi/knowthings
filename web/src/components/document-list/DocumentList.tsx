import type { DocumentRef } from '../../lib/reader-types';
import { uiIcon } from '../../lib/ui/react';
import { documentLine } from '../../lib/words';
import { List, ListItem } from '../list/List';
import './DocumentList.css';

export interface DocumentListProps {
  /** Sources carry the number the sentences name them by; found documents have none. */
  documents: (DocumentRef & { number?: number })[];
  onOpen: (doc_id: number) => void;
}

/** Documents to open, one row each: the sources of an answer, or what the search found. */
export function DocumentList({ documents, onOpen }: DocumentListProps) {
  return (
    <List lines="two" leading="icon">
      {documents.map((d) => (
        <ListItem
          key={d.doc_id}
          leadingContent={
            d.number ? (
              <span className="kt-documents__number">{d.number}</span>
            ) : (
              uiIcon('file-text')
            )
          }
          meta={documentLine(d)}
          title={d.file_name}
          onClick={() => onOpen(d.doc_id)}
        >
          {d.file_name}
        </ListItem>
      ))}
    </List>
  );
}
