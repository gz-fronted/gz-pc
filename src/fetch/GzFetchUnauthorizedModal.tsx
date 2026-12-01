import type { FC } from 'react';

import GzFetchUnauthorizedModalContent from './GzFetchUnauthorizedModalContent';

/** @deprecated 请使用 GzFetchFeedbackProvider 统一接入请求反馈。 */
const GzFetchUnauthorizedModal: FC = () => <GzFetchUnauthorizedModalContent />;

GzFetchUnauthorizedModal.displayName = 'GzFetchUnauthorizedModal';

export default GzFetchUnauthorizedModal;
