// Maps API and network failures to localized messages for notices and form errors. Used by every page that calls the API.
import { WayTogetherError } from '../api/client';
import { isMessageKey, t } from '../i18n';

const NOT_IMPLEMENTED_STATUS = 501;

export function describeError(error: unknown): string {
  if (!(error instanceof WayTogetherError)) {
    return t('error.generic');
  }
  if (error.status === NOT_IMPLEMENTED_STATUS) {
    return t('error.NOT_AVAILABLE_YET');
  }
  if (error.code === 'RATE_LIMITED') {
    return error.retryAfter === null
      ? t('error.RATE_LIMITED_NO_WAIT')
      : t('error.RATE_LIMITED', { seconds: error.retryAfter });
  }
  const key = `error.${error.code}`;
  return isMessageKey(key) ? t(key) : t('error.HTTP_ERROR');
}
