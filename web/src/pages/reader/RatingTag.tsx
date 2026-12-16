import { Tag } from '../../components/tag/Tag';
import type { Rating } from '../../lib/reader-types';

export function RatingTag({ rating }: { rating: Rating | null }) {
  if (!rating) return <span className="ui-quiet">평가 없음</span>;
  return rating === 'good' ? (
    <Tag sign="thumb-up">좋은 답</Tag>
  ) : (
    <Tag sign="thumb-down">나쁜 답</Tag>
  );
}
