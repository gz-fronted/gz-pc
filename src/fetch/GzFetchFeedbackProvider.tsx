import type { FC, PropsWithChildren } from 'react';

import { GzDebugFeedbackProvider } from './feedback';
import GzFetchUnauthorizedModalContent from './GzFetchUnauthorizedModalContent';

const GzFetchFeedbackProvider: FC<PropsWithChildren> = ({ children }) => (
  <GzDebugFeedbackProvider>
    <GzFetchUnauthorizedModalContent />
    {children}
  </GzDebugFeedbackProvider>
);

GzFetchFeedbackProvider.displayName = 'GzFetchFeedbackProvider';

export default GzFetchFeedbackProvider;
