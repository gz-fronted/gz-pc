import { message } from 'gz-ui-web';
import {
  useCallback,
  useEffect,
  useRef,
  type FC,
  type PropsWithChildren,
} from 'react';

import DebugErrorDrawer from './DebugErrorDrawer';
import { registerFeedbackHost } from './message-host';

const GzDebugFeedbackProvider: FC<PropsWithChildren> = ({ children }) => {
  const hostIdRef = useRef<symbol | undefined>(undefined);
  hostIdRef.current ??= Symbol('gz-debug-feedback-host');
  const hostId = hostIdRef.current;
  const [messageApi, messageContextHolder] = message.useMessage();
  const showErrorMessage = useCallback(
    (content: string): void => {
      void messageApi.error(content);
    },
    [messageApi],
  );
  const showSuccessMessage = useCallback(
    (content: string): void => {
      void messageApi.success(content);
    },
    [messageApi],
  );

  useEffect(
    () =>
      registerFeedbackHost(hostId, { showErrorMessage, showSuccessMessage }),
    [hostId, showErrorMessage, showSuccessMessage],
  );

  return (
    <>
      {messageContextHolder}
      <DebugErrorDrawer />
      {children}
    </>
  );
};

GzDebugFeedbackProvider.displayName = 'GzDebugFeedbackProvider';

export default GzDebugFeedbackProvider;
