import { message } from 'gz-ui-web';

type FeedbackHostId = symbol;
type ShowFeedbackMessage = (content: string) => void;

interface FeedbackHost {
  showErrorMessage: ShowFeedbackMessage;
  showSuccessMessage?: ShowFeedbackMessage;
}

const feedbackHosts = new Map<FeedbackHostId, FeedbackHost>();
let activeHostId: FeedbackHostId | undefined;

export const registerFeedbackHost = (
  hostId: FeedbackHostId,
  host: FeedbackHost,
): (() => void) => {
  feedbackHosts.set(hostId, host);
  activeHostId ??= hostId;

  return () => {
    feedbackHosts.delete(hostId);
    if (activeHostId !== hostId) {
      return;
    }

    const nextHost = feedbackHosts.keys().next();
    activeHostId = nextHost.done ? undefined : nextHost.value;
  };
};

export const showFeedbackErrorMessage = (content: string): void => {
  const activeHost =
    activeHostId === undefined ? undefined : feedbackHosts.get(activeHostId);
  if (activeHost) {
    activeHost.showErrorMessage(content);
    return;
  }

  message.error(content);
};

export const showFeedbackSuccessMessage = (content: string): void => {
  const activeHost =
    activeHostId === undefined ? undefined : feedbackHosts.get(activeHostId);
  if (activeHost?.showSuccessMessage) {
    activeHost.showSuccessMessage(content);
    return;
  }

  message.success(content);
};

export const resetFeedbackMessageHostForTests = (): void => {
  feedbackHosts.clear();
  activeHostId = undefined;
};
