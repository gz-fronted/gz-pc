import { Modal } from 'gz-ui-web';
import { useEffect, useRef, useSyncExternalStore, type FC } from 'react';

import {
  cancelUnauthorizedModal,
  completeUnauthorizedModal,
  confirmUnauthorizedModal,
  executeUnauthorizedAction,
  getUnauthorizedServerSnapshot,
  getUnauthorizedSnapshot,
  registerUnauthorizedModalHost,
  subscribeUnauthorized,
} from './unauthorized';

const GzFetchUnauthorizedModalContent: FC = () => {
  const hostIdRef = useRef<symbol | undefined>(undefined);
  hostIdRef.current ??= Symbol('gz-fetch-unauthorized-modal-host');
  const hostId = hostIdRef.current;
  const snapshot = useSyncExternalStore(
    subscribeUnauthorized,
    getUnauthorizedSnapshot,
    getUnauthorizedServerSnapshot,
  );

  useEffect(() => registerUnauthorizedModalHost(hostId), [hostId]);

  if (snapshot.activeHostId !== hostId) {
    return null;
  }

  const handleConfirm = (): void => {
    const options = confirmUnauthorizedModal();
    if (options) {
      executeUnauthorizedAction(options);
    }
  };

  return (
    <Modal
      afterClose={completeUnauthorizedModal}
      cancelText='取消'
      closable
      okText='重新登录'
      open={snapshot.phase === 'open'}
      title={snapshot.options?.modalTitle}
      onCancel={cancelUnauthorizedModal}
      onOk={handleConfirm}
    >
      {snapshot.options?.modalMessage}
    </Modal>
  );
};

GzFetchUnauthorizedModalContent.displayName = 'GzFetchUnauthorizedModalContent';

export default GzFetchUnauthorizedModalContent;
