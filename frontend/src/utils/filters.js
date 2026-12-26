/** What the list of campaigns can be filtered and sorted by, as the server names it. */

import { formatLabel } from '@/utils/format';

const toOptions = (values) => values.map((value) => ({ value, label: formatLabel(value) }));

/** The first three also find the community drives that ask for the same. */
export const TYPE_OPTIONS = toOptions([
  'fundraising', 'participation', 'goods-donation', 'community-drive',
]);

export const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  ...toOptions([
    'medical', 'education', 'social', 'animal-welfare', 'disaster-relief', 'women-empowerment',
    'child-welfare', 'environment', 'community-development', 'other',
  ]),
];

export const SORT_OPTIONS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'title', label: 'A → Z' },
  { value: '-title', label: 'Z → A' },
];
export const DEFAULT_SORT = SORT_OPTIONS[0].value;
