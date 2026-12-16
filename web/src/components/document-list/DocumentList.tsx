import type { ReactNode } from 'react';
import type { DocumentRef } from '../../lib/reader-types';
import { documentLine } from '../../lib/words';
import { uiIcon } from '../../lib/ui/react';
import { Box } from '../box/Box';
import { List, ListItem } from '../list/List';
import './DocumentList.css';

export interface DocumentListProps {
  heading: string;
  /** Sources carry the number the sentences name them by; found documents have none. */
  documents: (DocumentRef & { number?: number })[];
  /** The document open in the panel. */
  openId?: number | null;
  onOpen: (doc_id: number) => void;
  action?: ReactNode;
}

/** Documents to open, one row each: the sources of an answer, or what the search found. */
export function DocumentList({ heading, documents, openId, onOpen, action }: DocumentListProps) {
  return (
    <Box heading={`${heading} ${documents.length}개`} headingLevel={3} action={action}>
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
            selected={d.doc_id === openId}
            onClick={() => onOpen(d.doc_id)}
          >
            {d.file_name}
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
